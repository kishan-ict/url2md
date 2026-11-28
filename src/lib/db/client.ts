import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";
import { MIGRATIONS } from "./migrations";
import { databasePath, dataDir } from "../storage";

type Db = BetterSQLite3Database<typeof schema>;

interface DbBundle {
  sqlite: Database.Database;
  db: Db;
}

const globalForDb = globalThis as unknown as {
  __sitecraftDb?: DbBundle;
  __sitecraftReconciled?: boolean;
};

function applyMigrations(sqlite: Database.Database): void {
  sqlite.exec(
    `CREATE TABLE IF NOT EXISTS __schema_migrations (
       version INTEGER PRIMARY KEY NOT NULL,
       name TEXT NOT NULL,
       applied_at INTEGER NOT NULL
     );`,
  );
  const applied = new Set(
    (sqlite.prepare("SELECT version FROM __schema_migrations").all() as { version: number }[]).map(
      (r) => r.version,
    ),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    const run = sqlite.transaction(() => {
      sqlite.exec(migration.sql);
      sqlite
        .prepare("INSERT INTO __schema_migrations (version, name, applied_at) VALUES (?, ?, ?)")
        .run(migration.version, migration.name, Date.now());
    });
    run();
  }
}

function reconcileInterruptedJobs(sqlite: Database.Database): void {
  if (globalForDb.__sitecraftReconciled) return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  globalForDb.__sitecraftReconciled = true;
  const now = Date.now();
  sqlite
    .prepare(
      `UPDATE analysis_jobs
       SET status = 'failed', phase = 'failed',
           message = 'Interrupted by server restart',
           error = COALESCE(error, 'The server restarted while this analysis was running. Start a new analysis to retry.'),
           finished_at = COALESCE(finished_at, ?), updated_at = ?
       WHERE status IN ('queued', 'running', 'cancelling')`,
    )
    .run(now, now);
  sqlite
    .prepare(
      `UPDATE projects SET status = 'failed', updated_at = ?
       WHERE status = 'analyzing'
         AND NOT EXISTS (
           SELECT 1 FROM analysis_jobs j
           WHERE j.project_id = projects.id AND j.status IN ('paused','running','queued')
         )`,
    )
    .run(now);
}

export function getDb(): Db {
  return getDbBundle().db;
}

export function getSqlite(): Database.Database {
  return getDbBundle().sqlite;
}

function getDbBundle(): DbBundle {
  if (globalForDb.__sitecraftDb) return globalForDb.__sitecraftDb;

  const dbFile = databasePath();
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  fs.mkdirSync(dataDir(), { recursive: true });
  const sqlite = new Database(dbFile);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  applyMigrations(sqlite);
  reconcileInterruptedJobs(sqlite);
  const db = drizzle(sqlite, { schema });
  globalForDb.__sitecraftDb = { sqlite, db };
  return globalForDb.__sitecraftDb;
}

/** Test helper: close and reset the cached connection. */
export function closeDb(): void {
  if (globalForDb.__sitecraftDb) {
    globalForDb.__sitecraftDb.sqlite.close();
    globalForDb.__sitecraftDb = undefined;
    globalForDb.__sitecraftReconciled = false;
  }
}

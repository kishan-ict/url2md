import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb, getDb, getSqlite } from "@/lib/db/client";
import { projects, pages } from "@/lib/db/schema";
import { defaultCrawlOptions } from "@/lib/analysis-options";

let dir = "";
let previousDataDir: string | undefined;

beforeAll(() => {
  previousDataDir = process.env.DATA_DIR;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sitecraft-db-"));
  process.env.DATA_DIR = dir;
  closeDb();
});

afterAll(() => {
  closeDb();
  if (previousDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = previousDataDir;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("database bootstrap", () => {
  it("creates every table through embedded migrations", () => {
    const sqlite = getSqlite();
    const tables = (
      sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    ).map((row) => row.name);
    for (const table of [
      "projects",
      "analysis_jobs",
      "pages",
      "page_snapshots",
      "design_tokens",
      "components",
      "assets",
      "interactions",
      "exports",
      "job_events",
      "app_settings",
      "__schema_migrations",
    ]) {
      expect(tables).toContain(table);
    }
  });

  it("persists projects and enforces unique page URLs per project", () => {
    const db = getDb();
    const now = new Date();
    db.insert(projects)
      .values({
        id: "p1",
        name: "Fixture",
        url: "https://example.com",
        origin: "https://example.com",
        status: "analyzing",
        settingsJson: defaultCrawlOptions,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(pages)
      .values({
        id: "g1",
        projectId: "p1",
        url: "https://example.com/about",
        normalizedUrl: "https://example.com/about",
        path: "/about",
        depth: 1,
      })
      .run();

    expect(() =>
      db
        .insert(pages)
        .values({
          id: "g2",
          projectId: "p1",
          url: "https://example.com/about",
          normalizedUrl: "https://example.com/about",
          path: "/about",
          depth: 1,
        })
        .run(),
    ).toThrow();
  });

  it("keeps migrations idempotent across reconnects", () => {
    closeDb();
    const sqlite = getSqlite();
    const migrations = sqlite.prepare("SELECT count(*) AS c FROM __schema_migrations").get() as { c: number };
    expect(migrations.c).toBeGreaterThan(0);
    const project = getDb().select().from(projects).get();
    expect(project?.name).toBe("Fixture");
  });
});

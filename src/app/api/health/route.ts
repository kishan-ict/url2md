import fs from "node:fs";
import { json } from "@/lib/http";
import { dataDir, databasePath } from "@/lib/storage";
import { getDb } from "@/lib/db/client";
import { sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    getDb().get(sql`select 1`);
    return json({
      ok: true,
      version: "1.0.0",
      dataDir: dataDir(),
      database: databasePath(),
      databasePresent: fs.existsSync(databasePath()),
      privateTargetsAllowed: process.env.ALLOW_PRIVATE_TARGETS === "1",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return json({ ok: false, error: "Database unavailable" }, 500);
  }
}

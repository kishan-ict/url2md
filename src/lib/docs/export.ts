import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import archiver from "archiver";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { exports as exportsTable, projects as projectsTable, type ExportRow } from "@/lib/db/schema";
import { exportTimestamp, packageDir, projectDir, safeResolve, slugify } from "@/lib/storage";
import { generateDocumentation } from "./generate";

export async function createExport(projectId: string): Promise<ExportRow> {
  const db = getDb();
  const project = db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).get();
  if (!project) throw new Error("Project not found");

  await generateDocumentation(projectId);

  const exportsDir = path.join(projectDir(projectId), "exports");
  await fsp.mkdir(exportsDir, { recursive: true });
  const filename = `${slugify(project.name, "website")}-${exportTimestamp()}.zip`;
  const abs = path.join(exportsDir, filename);
  const rel = `exports/${filename}`;

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(abs);
    const archive = archiver("zip", { zlib: { level: 9 } });
    output.on("close", () => resolve());
    output.on("error", reject);
    archive.on("error", reject);
    archive.on("warning", (err) => {
      if (err.code !== "ENOENT") reject(err);
    });
    archive.pipe(output);
    archive.directory(packageDir(projectId), "website-analysis");
    void archive.finalize();
  });

  const stat = await fsp.stat(abs);
  const id = crypto.randomUUID();
  db.insert(exportsTable)
    .values({
      id,
      projectId,
      format: "zip",
      status: "ready",
      path: rel,
      fileSize: stat.size,
    })
    .run();
  return db.select().from(exportsTable).where(eq(exportsTable.id, id)).get()!;
}

export function getExportFile(
  projectId: string,
  exportId: string,
): { row: ExportRow; absolutePath: string } | null {
  const db = getDb();
  const row = db
    .select()
    .from(exportsTable)
    .where(and(eq(exportsTable.id, exportId), eq(exportsTable.projectId, projectId)))
    .get();
  if (!row || !row.path) return null;
  const abs = safeResolve(projectDir(projectId), row.path);
  if (!fs.existsSync(abs)) return null;
  return { row, absolutePath: abs };
}

export function deleteExport(projectId: string, exportId: string): void {
  const db = getDb();
  const row = db
    .select()
    .from(exportsTable)
    .where(and(eq(exportsTable.id, exportId), eq(exportsTable.projectId, projectId)))
    .get();
  if (!row) return;
  if (row.path) {
    try {
      const abs = safeResolve(projectDir(projectId), row.path);
      fs.rmSync(abs, { force: true });
    } catch {
      // ignore file cleanup errors
    }
  }
  db.delete(exportsTable).where(eq(exportsTable.id, exportId)).run();
}

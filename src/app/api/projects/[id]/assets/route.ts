import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { apiError, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { assets as assetsTable, pages as pagesTable } from "@/lib/db/schema";
import { getProjectRow } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = getProjectRow(id);
    const db = getDb();
    const rows = db
      .select()
      .from(assetsTable)
      .where(eq(assetsTable.projectId, id))
      .all();
    const pages = db
      .select({ id: pagesTable.id, url: pagesTable.url })
      .from(pagesTable)
      .where(eq(pagesTable.projectId, id))
      .all();
    const pageMap = new Map(pages.map((p) => [p.id, p.url]));
    return json({
      project: { name: project.name, url: project.url },
      assets: rows.map((row) => ({
        id: row.id,
        url: row.url,
        type: row.assetType,
        format: row.format,
        width: row.width,
        height: row.height,
        fileSize: row.fileSize,
        localPath: row.localPath,
        downloadStatus: row.downloadStatus,
        sha256: row.sha256,
        alt: row.alt,
        section: row.section,
        licenseNote: row.licenseNote,
        error: row.error,
        pageUrl: row.pageId ? pageMap.get(row.pageId) ?? null : null,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

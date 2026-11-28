import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { apiError, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { interactions as interactionsTable, pages as pagesTable } from "@/lib/db/schema";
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
      .from(interactionsTable)
      .where(eq(interactionsTable.projectId, id))
      .all();
    const pages = db
      .select({ id: pagesTable.id, url: pagesTable.url, title: pagesTable.title })
      .from(pagesTable)
      .where(eq(pagesTable.projectId, id))
      .all();
    const pageMap = new Map(pages.map((p) => [p.id, p]));
    return json({
      project: { name: project.name, url: project.url },
      interactions: rows.map((row) => ({
        id: row.id,
        type: row.type,
        selector: row.selector,
        label: row.label,
        description: row.description,
        evidence: row.evidenceJson,
        viewport: row.viewport,
        pageUrl: row.pageId ? pageMap.get(row.pageId)?.url ?? null : null,
        pageTitle: row.pageId ? pageMap.get(row.pageId)?.title ?? null : null,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

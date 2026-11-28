import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { apiError, iso, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { pageSnapshots, pages as pagesTable } from "@/lib/db/schema";
import { getProjectRow } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    getProjectRow(id);
    const db = getDb();
    const rows = db
      .select()
      .from(pagesTable)
      .where(eq(pagesTable.projectId, id))
      .all();
    const snapshots = db
      .select({
        pageId: pageSnapshots.pageId,
        viewport: pageSnapshots.viewport,
        screenshotPath: pageSnapshots.screenshotPath,
      })
      .from(pageSnapshots)
      .innerJoin(pagesTable, eq(pageSnapshots.pageId, pagesTable.id))
      .where(eq(pagesTable.projectId, id))
      .all();
    const shots = new Map<string, { desktop: string | null; mobile: string | null }>();
    for (const snap of snapshots) {
      const entry = shots.get(snap.pageId) ?? { desktop: null, mobile: null };
      if (snap.viewport === "mobile") entry.mobile = snap.screenshotPath;
      else entry.desktop = snap.screenshotPath;
      shots.set(snap.pageId, entry);
    }
    const pages = rows
      .map((page) => ({
        id: page.id,
        url: page.url,
        path: page.path,
        title: page.title,
        description: page.description,
        category: page.category,
        status: page.status,
        depth: page.depth,
        httpStatus: page.httpStatus,
        canonicalUrl: page.canonicalUrl,
        duplicateOf: page.duplicateOf,
        error: page.error,
        discoveredFrom: page.discoveredFrom,
        analyzedAt: iso(page.analyzedAt),
        createdAt: iso(page.createdAt),
        screenshots: shots.get(page.id) ?? { desktop: null, mobile: null },
        responsive: page.responsiveJson,
      }))
      .sort((a, b) => a.depth - b.depth || a.url.localeCompare(b.url));
    return json({ pages });
  } catch (err) {
    return apiError(err);
  }
}

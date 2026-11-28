import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { apiError, iso, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import {
  assets as assetsTable,
  interactions as interactionsTable,
  pageSnapshots,
  pages as pagesTable,
} from "@/lib/db/schema";
import { getProjectRow } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string; pageId: string }> }) {
  try {
    const { id, pageId } = await ctx.params;
    getProjectRow(id);
    const db = getDb();
    const page = db
      .select()
      .from(pagesTable)
      .where(and(eq(pagesTable.id, pageId), eq(pagesTable.projectId, id)))
      .get();
    if (!page) return json({ error: "Page not found" }, 404);

    const snapshots = db
      .select()
      .from(pageSnapshots)
      .where(eq(pageSnapshots.pageId, pageId))
      .all();
    const pageAssets = db.select().from(assetsTable).where(eq(assetsTable.pageId, pageId)).all();
    const pageInteractions = db
      .select()
      .from(interactionsTable)
      .where(eq(interactionsTable.pageId, pageId))
      .all();

    return json({
      page: {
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
        analyzedAt: iso(page.analyzedAt),
        responsive: page.responsiveJson,
      },
      snapshots: snapshots.map((snapshot) => ({
        viewport: snapshot.viewport,
        screenshotPath: snapshot.screenshotPath,
        renderedHtmlPath: snapshot.renderedHtmlPath,
        aiInterpretation: snapshot.aiInterpretation,
        evidence: snapshot.evidenceJson,
      })),
      assets: pageAssets.map((asset) => ({
        id: asset.id,
        url: asset.url,
        type: asset.assetType,
        format: asset.format,
        width: asset.width,
        height: asset.height,
        fileSize: asset.fileSize,
        localPath: asset.localPath,
        downloadStatus: asset.downloadStatus,
        alt: asset.alt,
        section: asset.section,
        licenseNote: asset.licenseNote,
        error: asset.error,
      })),
      interactions: pageInteractions.map((interaction) => ({
        id: interaction.id,
        type: interaction.type,
        selector: interaction.selector,
        label: interaction.label,
        description: interaction.description,
        evidence: interaction.evidenceJson,
        viewport: interaction.viewport,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { apiError, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { components as componentsTable } from "@/lib/db/schema";
import { getProjectRow } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = getProjectRow(id);
    const rows = getDb()
      .select()
      .from(componentsTable)
      .where(eq(componentsTable.projectId, id))
      .all();
    return json({
      project: { name: project.name, url: project.url, aiStatus: project.aiStatus },
      components: rows.map((row) => ({
        id: row.id,
        type: row.type,
        name: row.name,
        source: row.source,
        occurrences: row.occurrences,
        pageCount: row.pageCount,
        signature: row.signature,
        selectorSample: row.selectorSample,
        htmlSample: row.htmlSample,
        styles: row.stylesJson,
        interpretation: row.interpretation,
        confidence: row.confidence,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

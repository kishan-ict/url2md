import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { apiError, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { designTokens } from "@/lib/db/schema";
import { getProjectRow } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = getProjectRow(id);
    const rows = getDb()
      .select()
      .from(designTokens)
      .where(eq(designTokens.projectId, id))
      .all();
    return json({
      project: { name: project.name, url: project.url, aiStatus: project.aiStatus },
      tokens: rows.map((row) => ({
        id: row.id,
        category: row.category,
        name: row.name,
        value: row.value,
        count: row.count,
        source: row.source,
        evidence: row.evidenceJson,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

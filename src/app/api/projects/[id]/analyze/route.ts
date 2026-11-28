import { NextRequest } from "next/server";
import { apiError, json } from "@/lib/http";
import { getProjectSummary, reanalyzeProject } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await request.json().catch(() => ({}));
    const options = body.options ?? getProjectSummary(id).settings;
    const { jobId } = await reanalyzeProject(id, options);
    return json({ jobId, project: getProjectSummary(id) }, 201);
  } catch (err) {
    return apiError(err);
  }
}

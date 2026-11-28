import { NextRequest } from "next/server";
import { apiError, json } from "@/lib/http";
import { deleteProject, getProjectSummary, renameProject } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    return json({ project: getProjectSummary(id) });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await request.json().catch(() => ({}));
    const project = renameProject(id, String(body.name ?? ""));
    return json({ project });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    await deleteProject(id);
    return json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}

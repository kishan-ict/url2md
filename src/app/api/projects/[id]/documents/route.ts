import { NextRequest } from "next/server";
import { apiError, json } from "@/lib/http";
import { getProjectRow } from "@/lib/projects";
import {
  generateDocumentation,
  listPackageFiles,
  readPackageDocument,
} from "@/lib/docs/generate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    getProjectRow(id);
    const path = request.nextUrl.searchParams.get("path");
    if (path) {
      const content = await readPackageDocument(id, path);
      return json({ path, content });
    }
    const files = await listPackageFiles(id);
    return json({ files });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    getProjectRow(id);
    const result = await generateDocumentation(id);
    const files = await listPackageFiles(id);
    return json({ generated: result.files, files });
  } catch (err) {
    return apiError(err);
  }
}

import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import { apiError, json } from "@/lib/http";
import { getProjectRow } from "@/lib/projects";
import { getExportFile } from "@/lib/docs/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  ctx: { params: Promise<{ id: string; exportId: string }> },
) {
  try {
    const { id, exportId } = await ctx.params;
    getProjectRow(id);
    const file = getExportFile(id, exportId);
    if (!file) return json({ error: "Export not found" }, 404);
    const buffer = await fs.readFile(file.absolutePath);
    const filename = file.absolutePath.split(/[\\/]/).pop() ?? "export.zip";
    return new Response(new Uint8Array(buffer), {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${filename.replace(/"/g, "")}"`,
        "content-length": String(buffer.byteLength),
        "cache-control": "private, no-store",
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

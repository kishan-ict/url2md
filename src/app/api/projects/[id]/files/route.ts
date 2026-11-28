import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { apiError, json } from "@/lib/http";
import { getProjectRow } from "@/lib/projects";
import { contentTypeFor, packageDir, safeResolve } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    getProjectRow(id);
    const relative = request.nextUrl.searchParams.get("path");
    if (!relative) return json({ error: "path is required" }, 400);
    const abs = safeResolve(packageDir(id), relative);
    const stat = await fs.stat(abs).catch(() => null);
    if (!stat || !stat.isFile()) return json({ error: "File not found" }, 404);
    const buffer = await fs.readFile(abs);
    const contentType = contentTypeFor(abs);
    const download = request.nextUrl.searchParams.get("download") === "1";
    const filename = path.basename(abs).replace(/"/g, "");
    const headers: Record<string, string> = {
      "content-type": contentType,
      "content-length": String(buffer.byteLength),
      "cache-control": "private, max-age=60",
      "x-content-type-options": "nosniff",
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
    };
    if (contentType === "image/svg+xml" || contentType === "text/html") {
      headers["content-security-policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
    }
    return new Response(new Uint8Array(buffer), { headers });
  } catch (err) {
    return apiError(err);
  }
}

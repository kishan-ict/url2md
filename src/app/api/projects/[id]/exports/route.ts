import { NextRequest } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { apiError, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { exports as exportsTable, pages as pagesTable } from "@/lib/db/schema";
import { getProjectRow } from "@/lib/projects";
import { createExport, deleteExport } from "@/lib/docs/export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    getProjectRow(id);
    const rows = getDb()
      .select()
      .from(exportsTable)
      .where(eq(exportsTable.projectId, id))
      .orderBy(desc(exportsTable.createdAt))
      .all();
    return json({
      exports: rows.map((row) => ({
        id: row.id,
        format: row.format,
        status: row.status,
        fileSize: row.fileSize,
        error: row.error,
        createdAt: row.createdAt?.toISOString() ?? null,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = getProjectRow(id);
    const analyzed = getDb()
      .select({ count: sql<number>`count(*)` })
      .from(pagesTable)
      .where(and(eq(pagesTable.projectId, id), eq(pagesTable.status, "analyzed")))
      .get();
    if (Number(analyzed?.count ?? 0) === 0) {
      return json({ error: "Analyse at least one page before creating an export." }, 400);
    }
    const row = await createExport(id);
    return json(
      {
        export: {
          id: row.id,
          format: row.format,
          status: row.status,
          fileSize: row.fileSize,
          createdAt: row.createdAt?.toISOString() ?? null,
        },
        project: project.name,
      },
      201,
    );
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    getProjectRow(id);
    const exportId = request.nextUrl.searchParams.get("exportId");
    if (!exportId) return json({ error: "exportId is required" }, 400);
    deleteExport(id, exportId);
    return json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}

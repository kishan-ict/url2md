import { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { apiError, iso, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { jobEvents } from "@/lib/db/schema";
import { getProjectSummary } from "@/lib/projects";
import { getActiveJob } from "@/lib/jobs/controller";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const project = getProjectSummary(id);
    const active = getActiveJob();
    const events = project.job
      ? getDb()
          .select()
          .from(jobEvents)
          .where(eq(jobEvents.jobId, project.job.id))
          .orderBy(desc(jobEvents.createdAt))
          .limit(100)
          .all()
          .map((event) => ({
            id: event.id,
            level: event.level,
            message: event.message,
            createdAt: iso(event.createdAt),
          }))
          .reverse()
      : [];
    return json({
      project,
      job: project.job,
      events,
      isActive: active?.projectId === id,
    });
  } catch (err) {
    return apiError(err);
  }
}

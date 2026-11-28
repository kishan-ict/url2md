import { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { apiError, iso, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { analysisJobs, jobEvents, projects as projectsTable } from "@/lib/db/schema";
import { serializeJob } from "@/lib/projects";
import { isJobActive } from "@/lib/jobs/controller";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  try {
    const { jobId } = await ctx.params;
    const db = getDb();
    const job = db.select().from(analysisJobs).where(eq(analysisJobs.id, jobId)).get();
    if (!job) return json({ error: "Job not found" }, 404);
    const project = db.select().from(projectsTable).where(eq(projectsTable.id, job.projectId)).get();
    const events = db
      .select()
      .from(jobEvents)
      .where(eq(jobEvents.jobId, jobId))
      .orderBy(desc(jobEvents.createdAt))
      .limit(100)
      .all()
      .map((event) => ({
        id: event.id,
        level: event.level,
        message: event.message,
        createdAt: iso(event.createdAt),
      }))
      .reverse();
    return json({
      job: serializeJob(job),
      project: project
        ? { id: project.id, name: project.name, url: project.url, status: project.status, aiStatus: project.aiStatus }
        : null,
      events,
      isActive: isJobActive(jobId),
    });
  } catch (err) {
    return apiError(err);
  }
}

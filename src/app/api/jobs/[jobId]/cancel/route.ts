import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { apiError, json } from "@/lib/http";
import { getDb } from "@/lib/db/client";
import { analysisJobs } from "@/lib/db/schema";
import { serializeJob } from "@/lib/projects";
import { cancelJob } from "@/lib/jobs/controller";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(_request: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  try {
    const { jobId } = await ctx.params;
    await cancelJob(jobId);
    const job = getDb().select().from(analysisJobs).where(eq(analysisJobs.id, jobId)).get();
    if (!job) return json({ error: "Job not found" }, 404);
    return json({ job: serializeJob(job) });
  } catch (err) {
    return apiError(err);
  }
}

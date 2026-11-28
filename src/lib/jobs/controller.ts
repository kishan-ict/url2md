import crypto from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  analysisJobs,
  pages as pagesTable,
  projects as projectsTable,
} from "@/lib/db/schema";
import type { CrawlOptions } from "@/lib/analysis-options";
import { logJobEvent, resetProjectAnalysis, runAnalysis, type JobControl } from "./runner";
import { ensureProjectDirs } from "@/lib/storage";

interface ActiveEntry {
  jobId: string;
  projectId: string;
  control: JobControl;
  startedAt: number;
}

const globalForJobs = globalThis as unknown as {
  __sitecraftActiveJobs?: Map<string, ActiveEntry>;
};

function registry(): Map<string, ActiveEntry> {
  if (!globalForJobs.__sitecraftActiveJobs) {
    globalForJobs.__sitecraftActiveJobs = new Map();
  }
  return globalForJobs.__sitecraftActiveJobs;
}

export function getActiveJob(): { jobId: string; projectId: string } | null {
  const first = registry().values().next().value as ActiveEntry | undefined;
  return first ? { jobId: first.jobId, projectId: first.projectId } : null;
}

export function isJobActive(jobId: string): boolean {
  return registry().has(jobId);
}

export class AnalysisBusyError extends Error {
  constructor(public readonly activeJobId: string) {
    super("Another analysis is already running. Wait for it to finish or cancel it first.");
    this.name = "AnalysisBusyError";
  }
}

function startRunner(jobId: string, projectId: string): void {
  if (registry().has(jobId)) return;
  const control: JobControl = {
    paused: false,
    cancelled: false,
    abort: new AbortController(),
    closeBrowser: null,
  };
  registry().set(jobId, { jobId, projectId, control, startedAt: Date.now() });
  void runAnalysis(jobId, control)
    .catch((err) => {
      console.error("[analysis] runner crashed", err);
    })
    .finally(() => {
      registry().delete(jobId);
    });
}

export function createJobForProject(
  projectId: string,
  options: CrawlOptions,
): { jobId: string } {
  const db = getDb();
  const project = db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).get();
  if (!project) throw new Error("Project not found");
  const active = getActiveJob();
  if (active) throw new AnalysisBusyError(active.jobId);

  const jobId = crypto.randomUUID();
  db.transaction(() => {
    db.insert(analysisJobs)
      .values({
        id: jobId,
        projectId,
        status: "queued",
        phase: "queued",
        progress: 0,
        message: "Queued",
        optionsJson: options,
      })
      .run();
    db.update(projectsTable)
      .set({ status: "queued", settingsJson: options, updatedAt: new Date() })
      .where(eq(projectsTable.id, projectId))
      .run();
  });
  return { jobId };
}

export async function startFreshAnalysis(
  projectId: string,
  options: CrawlOptions,
): Promise<{ jobId: string }> {
  const active = getActiveJob();
  if (active) throw new AnalysisBusyError(active.jobId);
  await resetProjectAnalysis(projectId);
  await ensureProjectDirs(projectId);
  const { jobId } = createJobForProject(projectId, options);
  logJobEvent(jobId, "info", "Job created");
  startRunner(jobId, projectId);
  return { jobId };
}

export function resumeJob(jobId: string): void {
  const db = getDb();
  const job = db.select().from(analysisJobs).where(eq(analysisJobs.id, jobId)).get();
  if (!job) throw new Error("Job not found");
  if (isJobActive(jobId)) return;
  if (job.status !== "paused" && job.status !== "queued") {
    throw new Error(`Only paused or queued jobs can be resumed (current status: ${job.status})`);
  }
  const active = getActiveJob();
  if (active) throw new AnalysisBusyError(active.jobId);
  db.update(analysisJobs)
    .set({ status: "queued", phase: "queued", message: "Resuming analysis", finishedAt: null, updatedAt: new Date() })
    .where(eq(analysisJobs.id, jobId))
    .run();
  startRunner(jobId, job.projectId);
}

export async function pauseJob(jobId: string): Promise<void> {
  const db = getDb();
  const job = db.select().from(analysisJobs).where(eq(analysisJobs.id, jobId)).get();
  if (!job) throw new Error("Job not found");
  const active = registry().get(jobId);
  if (active) {
    active.control.paused = true;
    db.update(analysisJobs)
      .set({
        status: "pausing",
        message: "Pausing after the current page finishes",
        updatedAt: new Date(),
      })
      .where(eq(analysisJobs.id, jobId))
      .run();
    return;
  }
  db.update(pagesTable)
    .set({ status: "discovered", updatedAt: new Date() })
    .where(and(eq(pagesTable.projectId, job.projectId), eq(pagesTable.status, "analyzing")))
    .run();
  db.update(analysisJobs)
    .set({ status: "paused", phase: "paused", message: "Paused", updatedAt: new Date() })
    .where(eq(analysisJobs.id, jobId))
    .run();
  db.update(projectsTable)
    .set({ status: "paused", updatedAt: new Date() })
    .where(eq(projectsTable.id, job.projectId))
    .run();
}

export async function cancelJob(jobId: string): Promise<void> {
  const db = getDb();
  const job = db.select().from(analysisJobs).where(eq(analysisJobs.id, jobId)).get();
  if (!job) throw new Error("Job not found");
  const active = registry().get(jobId);
  if (active) {
    active.control.cancelled = true;
    active.control.abort.abort();
    active.control.closeBrowser?.();
    db.update(analysisJobs)
      .set({ status: "cancelling", message: "Cancelling…", updatedAt: new Date() })
      .where(eq(analysisJobs.id, jobId))
      .run();
    return;
  }
  db.update(pagesTable)
    .set({ status: "discovered", updatedAt: new Date() })
    .where(and(eq(pagesTable.projectId, job.projectId), eq(pagesTable.status, "analyzing")))
    .run();
  db.update(analysisJobs)
    .set({
      status: "cancelled",
      phase: "cancelled",
      message: "Cancelled by user",
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(analysisJobs.id, jobId))
    .run();
  db.update(projectsTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(projectsTable.id, job.projectId))
    .run();
}

export function latestJob(projectId: string): typeof analysisJobs.$inferSelect | null {
  return (
    getDb()
      .select()
      .from(analysisJobs)
      .where(eq(analysisJobs.projectId, projectId))
      .orderBy(desc(analysisJobs.createdAt))
      .limit(1)
      .get() ?? null
  );
}

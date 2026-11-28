import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  analysisJobs,
  assets as assetsTable,
  components as componentsTable,
  designTokens,
  exports as exportsTable,
  interactions as interactionsTable,
  pages as pagesTable,
  projects as projectsTable,
  type AnalysisJobRow,
  type ProjectRow,
} from "@/lib/db/schema";
import { assertUrlSafety } from "@/lib/security/ssrf";
import { normalizeUrl } from "@/lib/crawler/url";
import { parseCrawlOptions, type CrawlOptions } from "@/lib/analysis-options";
import { HttpError } from "@/lib/http";
import {
  cancelJob,
  getActiveJob,
  startFreshAnalysis,
} from "@/lib/jobs/controller";
import { removeProjectDir } from "@/lib/storage";

export interface ProjectCounts {
  pages: number;
  analyzed: number;
  failed: number;
  tokens: number;
  components: number;
  assets: number;
  interactions: number;
  exports: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  url: string;
  origin: string;
  status: string;
  aiStatus: string | null;
  aiModel: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
  settings: CrawlOptions;
  job: AnalysisJobSummary | null;
  counts: ProjectCounts;
}

export interface AnalysisJobSummary {
  id: string;
  projectId: string;
  status: string;
  phase: string;
  progress: number;
  message: string;
  pagesDiscovered: number;
  pagesAnalyzed: number;
  pagesFailed: number;
  pagesSkipped: number;
  error: string | null;
  createdAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  options: CrawlOptions;
}

export function serializeJob(job: AnalysisJobRow): AnalysisJobSummary {
  return {
    id: job.id,
    projectId: job.projectId,
    status: job.status,
    phase: job.phase,
    progress: job.progress,
    message: job.message,
    pagesDiscovered: job.pagesDiscovered,
    pagesAnalyzed: job.pagesAnalyzed,
    pagesFailed: job.pagesFailed,
    pagesSkipped: job.pagesSkipped,
    error: job.error,
    createdAt: job.createdAt?.toISOString() ?? null,
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    options: job.optionsJson,
  };
}

function latestJobsByProject(): Map<string, AnalysisJobRow> {
  const jobs = getDb()
    .select()
    .from(analysisJobs)
    .orderBy(desc(analysisJobs.createdAt))
    .all();
  const map = new Map<string, AnalysisJobRow>();
  for (const job of jobs) {
    if (!map.has(job.projectId)) map.set(job.projectId, job);
  }
  return map;
}

function countMap(table: "pages" | "tokens" | "components" | "assets" | "interactions" | "exports", projectId: string): Record<string, number> {
  const db = getDb();
  if (table === "pages") {
    const rows = db
      .select({ status: pagesTable.status, count: sql<number>`count(*)` })
      .from(pagesTable)
      .where(eq(pagesTable.projectId, projectId))
      .groupBy(pagesTable.status)
      .all();
    return Object.fromEntries(rows.map((r) => [r.status, Number(r.count)]));
  }
  const tableRef =
    table === "tokens"
      ? designTokens
      : table === "components"
        ? componentsTable
        : table === "assets"
          ? assetsTable
          : table === "interactions"
            ? interactionsTable
            : exportsTable;
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(tableRef)
    .where(eq(tableRef.projectId, projectId))
    .get();
  return { all: Number(row?.count ?? 0) };
}

export function getProjectCounts(projectId: string): ProjectCounts {
  const pages = countMap("pages", projectId);
  return {
    pages: Object.values(pages).reduce((a, b) => a + b, 0),
    analyzed: pages.analyzed ?? 0,
    failed: pages.failed ?? 0,
    tokens: countMap("tokens", projectId).all ?? 0,
    components: countMap("components", projectId).all ?? 0,
    assets: countMap("assets", projectId).all ?? 0,
    interactions: countMap("interactions", projectId).all ?? 0,
    exports: countMap("exports", projectId).all ?? 0,
  };
}

export function serializeProject(project: ProjectRow, job: AnalysisJobRow | undefined, counts: ProjectCounts): ProjectSummary {
  return {
    id: project.id,
    name: project.name,
    url: project.url,
    origin: project.origin,
    status: project.status,
    aiStatus: project.aiStatus,
    aiModel: project.aiModel,
    createdAt: project.createdAt?.toISOString() ?? null,
    updatedAt: project.updatedAt?.toISOString() ?? null,
    expiresAt: project.expiresAt?.toISOString() ?? null,
    settings: project.settingsJson,
    job: job ? serializeJob(job) : null,
    counts,
  };
}

export async function cleanupExpiredProjects(): Promise<number> {
  const db = getDb();
  const now = Date.now();
  const all = db.select().from(projectsTable).all();
  let removed = 0;
  for (const p of all) {
    if (p.expiresAt && p.expiresAt.getTime() <= now) {
      db.delete(projectsTable).where(eq(projectsTable.id, p.id)).run();
      await removeProjectDir(p.id).catch(() => undefined);
      removed += 1;
    }
  }
  return removed;
}

export function listProjects(clientIp?: string): ProjectSummary[] {
  void cleanupExpiredProjects().catch(() => undefined);
  const db = getDb();
  const projects = clientIp
    ? db.select().from(projectsTable).where(eq(projectsTable.clientIp, clientIp)).orderBy(desc(projectsTable.updatedAt)).all()
    : db.select().from(projectsTable).orderBy(desc(projectsTable.updatedAt)).all();
  const jobs = latestJobsByProject();
  return projects.map((project) => serializeProject(project, jobs.get(project.id), getProjectCounts(project.id)));
}

export function getProjectRow(projectId: string): ProjectRow {
  const project = getDb().select().from(projectsTable).where(eq(projectsTable.id, projectId)).get();
  if (!project) throw new HttpError(404, "Project not found");
  return project;
}

export function getProjectSummary(projectId: string): ProjectSummary {
  const project = getProjectRow(projectId);
  const job = latestJobsByProject().get(projectId);
  return serializeProject(project, job, getProjectCounts(projectId));
}

export interface CreateProjectInput {
  url: string;
  name?: string;
  options?: unknown;
  clientIp?: string;
}

export async function createProject(input: CreateProjectInput): Promise<{ project: ProjectSummary; jobId: string }> {
  let normalized;
  try {
    normalized = normalizeUrl(input.url.trim());
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : "Invalid URL");
  }
  await assertUrlSafety(normalized.url);

  const active = getActiveJob();
  if (active) {
    throw new HttpError(409, "Another analysis is already running. Wait for it to finish or cancel it first.");
  }

  const options = parseCrawlOptions(input.options ?? {});
  let name = input.name?.trim();
  if (!name) {
    const u = new URL(normalized.url);
    name = u.pathname === "/" ? u.hostname : `${u.hostname}${u.pathname}`;
  }
  name = name.slice(0, 120);

  const id = crypto.randomUUID();
  const db = getDb();
  db.insert(projectsTable)
    .values({
      id,
      name,
      url: normalized.url,
      origin: normalized.origin,
      status: "queued",
      settingsJson: options,
      aiStatus: "not-requested",
      clientIp: input.clientIp ?? null,
    })
    .run();

  try {
    const { jobId } = await startFreshAnalysis(id, options);
    return { project: getProjectSummary(id), jobId };
  } catch (err) {
    db.delete(projectsTable).where(eq(projectsTable.id, id)).run();
    await removeProjectDir(id).catch(() => undefined);
    throw err;
  }
}

export async function reanalyzeProject(projectId: string, optionsInput: unknown): Promise<{ jobId: string }> {
  getProjectRow(projectId);
  const options = parseCrawlOptions(optionsInput);
  return startFreshAnalysis(projectId, options);
}

export async function deleteProject(projectId: string): Promise<void> {
  getProjectRow(projectId);
  const active = getActiveJob();
  if (active?.projectId === projectId) {
    try {
      await cancelJob(active.jobId);
    } catch {
      // continue; the runner will fail safely if the project disappears
    }
    throw new HttpError(409, "Analysis cancelled. Wait a moment, then delete the project again.");
  }
  const db = getDb();
  db.delete(projectsTable).where(eq(projectsTable.id, projectId)).run();
  await removeProjectDir(projectId);
}

export function extendProjectExpiry(projectId: string, minutes: 5 | 10): ProjectSummary {
  const project = getProjectRow(projectId);
  const base = project.expiresAt && project.expiresAt.getTime() > Date.now()
    ? project.expiresAt.getTime()
    : Date.now();
  const nextExpiry = new Date(base + minutes * 60 * 1000);
  getDb()
    .update(projectsTable)
    .set({ expiresAt: nextExpiry, updatedAt: new Date() })
    .where(eq(projectsTable.id, projectId))
    .run();
  return getProjectSummary(projectId);
}

export function renameProject(projectId: string, name: string): ProjectSummary {
  const trimmed = name.trim();
  if (!trimmed) throw new HttpError(400, "Project name cannot be empty");
  getDb()
    .update(projectsTable)
    .set({ name: trimmed.slice(0, 120), updatedAt: new Date() })
    .where(eq(projectsTable.id, projectId))
    .run();
  return getProjectSummary(projectId);
}

export function getDashboardStats() {
  const db = getDb();
  const projects = listProjects();
  const analyzedPages = db
    .select({ count: sql<number>`count(*)` })
    .from(pagesTable)
    .where(eq(pagesTable.status, "analyzed"))
    .get();
  const tokens = db.select({ count: sql<number>`count(*)` }).from(designTokens).get();
  const components = db.select({ count: sql<number>`count(*)` }).from(componentsTable).get();
  const assets = db.select({ count: sql<number>`count(*)` }).from(assetsTable).get();
  const exports = db.select({ count: sql<number>`count(*)` }).from(exportsTable).get();
  return {
    projects: projects.length,
    running: projects.filter((p) => ["queued", "analyzing", "pausing", "cancelling"].includes(p.status)).length,
    completed: projects.filter((p) => p.status === "completed").length,
    analyzedPages: Number(analyzedPages?.count ?? 0),
    tokens: Number(tokens?.count ?? 0),
    components: Number(components?.count ?? 0),
    assets: Number(assets?.count ?? 0),
    exports: Number(exports?.count ?? 0),
  };
}

export function findProjectIdForJob(jobId: string): string | null {
  const row = getDb()
    .select({ projectId: analysisJobs.projectId })
    .from(analysisJobs)
    .where(eq(analysisJobs.id, jobId))
    .get();
  return row?.projectId ?? null;
}

export function analysisRunningForProject(projectId: string): boolean {
  const active = getActiveJob();
  if (active?.projectId === projectId) return true;
  const job = getDb()
    .select({ id: analysisJobs.id })
    .from(analysisJobs)
    .where(and(eq(analysisJobs.projectId, projectId), sql`status in ('queued','running','pausing','cancelling')`))
    .get();
  return !!job;
}

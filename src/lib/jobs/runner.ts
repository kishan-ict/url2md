import crypto from "node:crypto";
import fs from "node:fs/promises";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  analysisJobs,
  assets as assetsTable,
  components as componentsTable,
  designTokens,
  interactions as interactionsTable,
  jobEvents,
  pageSnapshots,
  pages as pagesTable,
  projects as projectsTable,
  type AnalysisJobRow,
} from "@/lib/db/schema";
import type { CrawlOptions } from "@/lib/analysis-options";
import {
  closeBrowser,
  launchBrowser,
  renderPage,
  type PageRenderResult,
} from "@/lib/crawler/browser";
import { AssetDownloader } from "@/lib/crawler/assets";
import {
  collectInternalLinks,
  discoverSitemapUrls,
  loadRobotsTxt,
} from "@/lib/crawler/discovery";
import {
  categorizePage,
  isPathAllowed,
  type RobotsTxt,
} from "@/lib/crawler/robots";
import { normalizeUrl } from "@/lib/crawler/url";
import { diffResponsive, aggregateProject } from "@/lib/analysis/aggregate";
import { interpretProject } from "@/lib/ai/ollama";
import { generateDocumentation } from "@/lib/docs/generate";
import { getAppSettings } from "@/lib/settings";
import {
  ensureProjectDirs,
  evidenceDir,
  packageDir,
  removeProjectDir,
} from "@/lib/storage";
import type { PageEvidence } from "@/types/evidence";

export interface JobControl {
  paused: boolean;
  cancelled: boolean;
  abort: AbortController;
  closeBrowser: (() => void) | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class RateGate {
  private nextAt = 0;
  constructor(private readonly delayMs: number) {}
  async wait(): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.nextAt);
    this.nextAt = at + this.delayMs;
    if (at > now) await sleep(at - now);
  }
}

export function logJobEvent(jobId: string, level: "info" | "warn" | "error" | "success", message: string): void {
  try {
    getDb()
      .insert(jobEvents)
      .values({
        id: crypto.randomUUID(),
        jobId,
        level,
        message: message.slice(0, 1000),
      })
      .run();
  } catch {
    // Event logging must never break an analysis.
  }
}

function updateJob(jobId: string, patch: Partial<typeof analysisJobs.$inferInsert>): void {
  getDb()
    .update(analysisJobs)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(analysisJobs.id, jobId))
    .run();
}

function setProjectStatus(projectId: string, status: string): void {
  getDb()
    .update(projectsTable)
    .set({ status, updatedAt: new Date() })
    .where(eq(projectsTable.id, projectId))
    .run();
}

export async function resetProjectAnalysis(projectId: string): Promise<void> {
  const db = getDb();
  db.delete(pagesTable).where(eq(pagesTable.projectId, projectId)).run();
  db.delete(assetsTable).where(eq(assetsTable.projectId, projectId)).run();
  db.delete(interactionsTable).where(eq(interactionsTable.projectId, projectId)).run();
  db.delete(componentsTable).where(eq(componentsTable.projectId, projectId)).run();
  db.delete(designTokens).where(eq(designTokens.projectId, projectId)).run();
  db.update(projectsTable)
    .set({ aiStatus: "not-requested", aiSummary: null, aiModel: null, aiAt: null, status: "draft", updatedAt: new Date() })
    .where(eq(projectsTable.id, projectId))
    .run();
  await fs.rm(packageDir(projectId), { recursive: true, force: true }).catch(() => undefined);
  await fs.rm(evidenceDir(projectId), { recursive: true, force: true }).catch(() => undefined);
  await ensureProjectDirs(projectId);
}

interface Counters {
  discovered: number;
  analyzed: number;
  failed: number;
  skipped: number;
}

function getCounters(projectId: string): Counters {
  const db = getDb();
  const rows = db
    .select({ status: pagesTable.status, count: sql<number>`count(*)` })
    .from(pagesTable)
    .where(eq(pagesTable.projectId, projectId))
    .groupBy(pagesTable.status)
    .all();
  const map = new Map(rows.map((r) => [r.status, Number(r.count)]));
  return {
    discovered: map.get("discovered") ?? 0,
    analyzed: map.get("analyzed") ?? 0,
    failed: map.get("failed") ?? 0,
    skipped: map.get("skipped") ?? 0,
  };
}

function refreshJobCounters(jobId: string, projectId: string, progress: number, message?: string): Counters {
  const counters = getCounters(projectId);
  const patch: Partial<typeof analysisJobs.$inferInsert> = {
    pagesDiscovered: counters.discovered + counters.analyzed + counters.failed + counters.skipped,
    pagesAnalyzed: counters.analyzed,
    pagesFailed: counters.failed,
    pagesSkipped: counters.skipped,
    progress: Math.max(0, Math.min(100, Math.round(progress * 10) / 10)),
    updatedAt: new Date(),
  };
  if (message) patch.message = message;
  updateJob(jobId, patch);
  return counters;
}

function insertDiscoveredPage(input: {
  projectId: string;
  url: string;
  depth: number;
  discoveredFrom: string | null;
}): boolean {
  const db = getDb();
  try {
    const normalized = normalizeUrl(input.url);
    const result = db
      .insert(pagesTable)
      .values({
        id: crypto.randomUUID(),
        projectId: input.projectId,
        url: normalized.url,
        normalizedUrl: normalized.normalized,
        path: normalized.pathname,
        depth: input.depth,
        status: "discovered",
        category: "other",
        discoveredFrom: input.discoveredFrom,
      })
      .onConflictDoNothing()
      .run();
    return result.changes > 0;
  } catch {
    return false;
  }
}

function contentHash(evidence: PageEvidence): string {
  const sections = evidence.outline.map((s) => `${s.heading}|${s.textSample.slice(0, 120)}`).join("||");
  return crypto
    .createHash("sha256")
    .update(`${evidence.meta.title}|${evidence.meta.h1.join("|")}|${sections}`)
    .digest("hex");
}

async function processPage(input: {
  job: AnalysisJobRow;
  pageId: string;
  pageUrl: string;
  depth: number;
  origin: string;
  options: CrawlOptions;
  robots: RobotsTxt | null;
  gate: RateGate;
  downloader: AssetDownloader;
  control: JobControl;
  totalDiscoveredCap: number;
  browser: import("playwright").Browser;
}): Promise<void> {
  const db = getDb();
  const { job, pageId, pageUrl, options, control } = input;
  if (control.cancelled) throw new Error("Analysis cancelled");

  await input.gate.wait();
  const attempt = async (): Promise<PageRenderResult> =>
    renderPage(input.browser, {
      projectId: job.projectId,
      pageId,
      projectUrl: pageUrl,
      options,
      signal: control.abort.signal,
      includeMobile: options.analyzeMobile,
    });

  let rendered: PageRenderResult | null = null;
  let lastError: Error | null = null;
  for (let tryIndex = 0; tryIndex < 2; tryIndex++) {
    if (control.cancelled) throw new Error("Analysis cancelled");
    try {
      rendered = await attempt();
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (control.cancelled) break;
      if (tryIndex === 0) {
        logJobEvent(job.id, "warn", `Retrying ${pageUrl} after: ${lastError.message}`);
        await sleep(800);
      }
    }
  }

  if (!rendered) {
    db.update(pagesTable)
      .set({
        status: "failed",
        error: (lastError?.message ?? "Render failed").slice(0, 2000),
        updatedAt: new Date(),
        analyzedAt: new Date(),
      })
      .where(eq(pagesTable.id, pageId))
      .run();
    logJobEvent(job.id, "error", `Failed ${pageUrl}: ${lastError?.message ?? "unknown error"}`);
    return;
  }

  const desktop = rendered.desktop;
  const mobile = rendered.mobile;
  const evidence = desktop.evidence;
  const title = evidence.meta.title || evidence.meta.h1[0] || pageUrl;
  const category = categorizePage(pageUrl, title, evidence.meta.h1);
  const hash = contentHash(evidence);
  const duplicate = db
    .select({ id: pagesTable.id, url: pagesTable.url })
    .from(pagesTable)
    .where(
      and(
        eq(pagesTable.projectId, job.projectId),
        eq(pagesTable.contentHash, hash),
        eq(pagesTable.status, "analyzed"),
      ),
    )
    .get();

  const canonical = evidence.meta.canonical
    ? (() => {
        try {
          return normalizeUrl(evidence.meta.canonical).url;
        } catch {
          return evidence.meta.canonical;
        }
      })()
    : null;

  const responsive = mobile ? diffResponsive(desktop.evidence, mobile.evidence) : null;

  db.transaction(() => {
    db.delete(pageSnapshots).where(eq(pageSnapshots.pageId, pageId)).run();
    for (const capture of [desktop, mobile]) {
      if (!capture) continue;
      db.insert(pageSnapshots)
        .values({
          id: crypto.randomUUID(),
          pageId,
          viewport: capture.viewport,
          screenshotPath: capture.screenshotPath,
          renderedHtmlPath: capture.htmlPath,
          evidenceJson: capture.evidence,
        })
        .run();
    }
    db.update(pagesTable)
      .set({
        title: title.slice(0, 500),
        description: (evidence.meta.description || "").slice(0, 1000) || null,
        category,
        status: "analyzed",
        httpStatus: rendered?.httpStatus ?? null,
        canonicalUrl: canonical,
        contentHash: hash,
        duplicateOf: duplicate?.id ?? null,
        responsiveJson: responsive,
        error: null,
        analyzedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(pagesTable.id, pageId))
      .run();
  });

  let assetMessage = "";
  try {
    if (duplicate) {
      assetMessage = " (duplicate content; assets not re-downloaded)";
    } else {
      const stats = await input.downloader.processPage(pageId, evidence);
      assetMessage = ` · ${stats.downloaded} assets saved`;
      if (stats.failed > 0) assetMessage += `, ${stats.failed} failed`;
    }
  } catch (err) {
    logJobEvent(job.id, "warn", `Asset extraction issue on ${pageUrl}: ${err instanceof Error ? err.message : "unknown"}`);
  }

  logJobEvent(
    job.id,
    "info",
    `Analysed ${pageUrl}${duplicate ? " (duplicate)" : ""}${assetMessage}`,
  );

  if (!input.control.cancelled) {
    const hrefs = [
      ...desktop.evidence.links.map((l) => l.href),
      ...(mobile?.evidence.links.map((l) => l.href) ?? []),
    ];
    const links = collectInternalLinks(hrefs, pageUrl, input.origin, options, input.robots);
    const counters = getCounters(job.projectId);
    let discoveredTotal = counters.discovered + counters.analyzed + counters.failed;
    let added = 0;
    for (const href of links) {
      if (input.depth + 1 > options.maxDepth) break;
      if (discoveredTotal >= input.totalDiscoveredCap) break;
      if (insertDiscoveredPage({
        projectId: job.projectId,
        url: href,
        depth: input.depth + 1,
        discoveredFrom: pageUrl,
      })) {
        discoveredTotal++;
        added++;
      }
    }
    if (added > 0) {
      logJobEvent(job.id, "info", `Discovered ${added} new internal page${added === 1 ? "" : "s"} from ${pageUrl}`);
    }
  }
}

async function finalizeCancelled(job: AnalysisJobRow): Promise<void> {
  const db = getDb();
  db.update(pagesTable)
    .set({ status: "discovered", updatedAt: new Date() })
    .where(and(eq(pagesTable.projectId, job.projectId), eq(pagesTable.status, "analyzing")))
    .run();
  updateJob(job.id, {
    status: "cancelled",
    phase: "cancelled",
    message: "Cancelled by user",
    finishedAt: new Date(),
    error: null,
  });
  setProjectStatus(job.projectId, "cancelled");
  logJobEvent(job.id, "warn", "Analysis cancelled by user");
}

async function finalizePaused(job: AnalysisJobRow, control: JobControl): Promise<void> {
  const db = getDb();
  db.update(pagesTable)
    .set({ status: "discovered", updatedAt: new Date() })
    .where(and(eq(pagesTable.projectId, job.projectId), eq(pagesTable.status, "analyzing")))
    .run();
  updateJob(job.id, {
    status: "paused",
    phase: "paused",
    message: "Paused — resume to continue from the next undiscovered page",
  });
  setProjectStatus(job.projectId, "paused");
  logJobEvent(job.id, "info", "Analysis paused");
  control.paused = false;
}

export async function runAnalysis(jobId: string, control: JobControl): Promise<void> {
  const db = getDb();
  const job = db.select().from(analysisJobs).where(eq(analysisJobs.id, jobId)).get();
  if (!job) return;
  const project = db.select().from(projectsTable).where(eq(projectsTable.id, job.projectId)).get();
  if (!project) return;

  const options = job.optionsJson as CrawlOptions;
  let browser: import("playwright").Browser | null = null;

  try {
    db.update(pagesTable)
      .set({ status: "discovered", updatedAt: new Date() })
      .where(and(eq(pagesTable.projectId, project.id), eq(pagesTable.status, "analyzing")))
      .run();
    updateJob(job.id, {
      status: "running",
      phase: "discovery",
      message: "Starting browser and checking crawl rules",
      startedAt: job.startedAt ?? new Date(),
      finishedAt: null,
      error: null,
    });
    setProjectStatus(project.id, "analyzing");
    await ensureProjectDirs(project.id);
    logJobEvent(job.id, "info", `Starting analysis of ${project.url}`);
    browser = await launchBrowser();
    control.closeBrowser = () => {
      void closeBrowser(browser);
    };

    const origin = new URL(project.url).origin;
    const robotsResult = options.respectRobots
      ? await loadRobotsTxt(origin)
      : { robots: null, crawlDelayMs: null, fetched: false, error: null };
    if (robotsResult.error) {
      logJobEvent(job.id, "warn", `robots.txt: ${robotsResult.error}`);
    }
    if (robotsResult.fetched) {
      logJobEvent(
        job.id,
        "info",
        `robots.txt loaded${robotsResult.robots?.sitemaps.length ? ` (${robotsResult.robots.sitemaps.length} sitemap reference(s))` : ""}`,
      );
    }

    const homePath = new URL(project.url).pathname || "/";
    if (
      options.respectRobots &&
      !isPathAllowed(robotsResult.robots, `${homePath}${new URL(project.url).search}`)
    ) {
      throw new Error("robots.txt disallows the requested start URL, so it was not fetched.");
    }

    if (control.cancelled) {
      await finalizeCancelled(job);
      return;
    }
    if (control.paused) {
      await finalizePaused(job, control);
      return;
    }

    const totalPagesBefore = Number(
      db
        .select({ c: sql<number>`count(*)` })
        .from(pagesTable)
        .where(eq(pagesTable.projectId, project.id))
        .get()?.c ?? 0,
    );
    if (totalPagesBefore === 0) {
      insertDiscoveredPage({
        projectId: project.id,
        url: project.url,
        depth: 0,
        discoveredFrom: null,
      });
    }

    if (options.useSitemap && totalPagesBefore === 0 && options.maxDepth >= 1) {
      const sitemap = await discoverSitemapUrls(origin, robotsResult.robots, options);
      const maxSeeds = Math.min(Math.max(options.maxPages * 2, 10), 120);
      let seeded = 0;
      for (const url of sitemap.urls) {
        if (seeded >= maxSeeds) break;
        if (insertDiscoveredPage({ projectId: project.id, url, depth: 1, discoveredFrom: "sitemap" })) seeded++;
      }
      logJobEvent(
        job.id,
        "info",
        sitemap.sitemapsFetched > 0
          ? `Sitemap discovery: ${sitemap.sitemapsFetched} sitemap(s), ${sitemap.urls.length} URL(s), ${seeded} added to queue`
          : "No sitemap found; relying on rendered link discovery",
      );
      for (const error of sitemap.errors.slice(0, 3)) logJobEvent(job.id, "warn", `Sitemap: ${error}`);
    }

    refreshJobCounters(job.id, project.id, 6, "Discovering pages");
    updateJob(job.id, { phase: "analyzing" });

    const crawlDelay = Math.min(
      30_000,
      Math.max(options.requestDelayMs, robotsResult.crawlDelayMs ?? 0, 150),
    );
    const gate = new RateGate(crawlDelay);
    const downloader = new AssetDownloader(project.id, options, () => gate.wait());
    const totalDiscoveredCap = Math.min(Math.max(options.maxPages * 4, 40), 400);
    const concurrency = Math.max(1, Math.min(3, options.concurrency));
    const active = new Set<Promise<void>>();
    const startedAt = Date.now();
    let attempted = 0;

    while (!control.cancelled && !control.paused) {
      const counters = getCounters(project.id);
      const attemptedCount = counters.analyzed + counters.failed + counters.skipped;
      if (attemptedCount >= options.maxPages) break;

      if (active.size >= concurrency) {
        await Promise.race(active);
        refreshJobCounters(
          job.id,
          project.id,
          8 + (77 * attemptedCount) / options.maxPages,
          `Analysing pages — ${attemptedCount}/${options.maxPages}`,
        );
        continue;
      }

      const next = db
        .select()
        .from(pagesTable)
        .where(and(eq(pagesTable.projectId, project.id), eq(pagesTable.status, "discovered")))
        .orderBy(pagesTable.depth, pagesTable.createdAt)
        .limit(1)
        .get();

      if (!next) {
        if (active.size === 0) break;
        await Promise.race(active);
        continue;
      }

      attempted++;
      db.update(pagesTable)
        .set({ status: "analyzing", updatedAt: new Date() })
        .where(eq(pagesTable.id, next.id))
        .run();
      refreshJobCounters(
        job.id,
        project.id,
        8 + (77 * attemptedCount) / options.maxPages,
        `Analysing ${next.path} (${attempted}/${options.maxPages})`,
      );

      const task = processPage({
        job,
        pageId: next.id,
        pageUrl: next.url,
        depth: next.depth,
        origin,
        options,
        robots: robotsResult.robots,
        gate,
        downloader,
        control,
        totalDiscoveredCap,
        browser,
      })
        .catch((err) => {
          const message = err instanceof Error ? err.message.slice(0, 2000) : String(err);
          if (control.cancelled) return;
          db.update(pagesTable)
            .set({ status: "failed", error: message, analyzedAt: new Date(), updatedAt: new Date() })
            .where(eq(pagesTable.id, next.id))
            .run();
          logJobEvent(job.id, "error", `Page task failed for ${next.url}: ${message}`);
        })
        .finally(() => {
          active.delete(task);
        });
      active.add(task);

      if (active.size >= concurrency) {
        await Promise.race(active);
      }
    }

    await Promise.allSettled([...active]);

    if (control.cancelled) {
      await finalizeCancelled(job);
      return;
    }
    if (control.paused) {
      await finalizePaused(job, control);
      return;
    }

    const counters = refreshJobCounters(
      job.id,
      project.id,
      86,
      "Aggregating design tokens and components",
    );
    if (counters.analyzed === 0) {
      updateJob(job.id, {
        status: "failed",
        phase: "failed",
        message: "No pages could be analysed",
        error:
          counters.failed > 0
            ? "Every discovered page failed to render. Check the page errors and confirm the site allows automated browsing."
            : "No crawlable pages were discovered.",
        finishedAt: new Date(),
      });
      setProjectStatus(project.id, "failed");
      logJobEvent(job.id, "error", "Analysis failed: no pages were analysed");
      return;
    }

    updateJob(job.id, { phase: "aggregating", progress: 88, message: "Building design system, components and reports" });
    const aggregation = await aggregateProject(project.id);
    logJobEvent(
      job.id,
      "success",
      `Aggregated ${aggregation.tokens} design tokens, ${aggregation.components} components and ${aggregation.interactions} interaction observations`,
    );

    if (control.cancelled) {
      await finalizeCancelled(job);
      return;
    }

    if (options.useAi) {
      updateJob(job.id, { phase: "ai", progress: 93, message: "Optional AI interpretation" });
      try {
        const settings = getAppSettings();
        const ai = await interpretProject(project.id, settings);
        if (ai.status === "completed") {
          db.update(projectsTable)
            .set({ aiStatus: "completed", updatedAt: new Date() })
            .where(eq(projectsTable.id, project.id))
            .run();
          logJobEvent(job.id, "success", `AI interpretation completed with ${ai.model}`);
        } else {
          db.update(projectsTable)
            .set({ aiStatus: ai.status, aiSummary: null, aiModel: ai.model, aiAt: new Date(), updatedAt: new Date() })
            .where(eq(projectsTable.id, project.id))
            .run();
          logJobEvent(
            job.id,
            "warn",
            `AI interpretation ${ai.status}: ${ai.error ?? "not available"}. Deterministic extraction is unaffected.`,
          );
        }
      } catch (err) {
        logJobEvent(job.id, "warn", `AI interpretation failed: ${err instanceof Error ? err.message : "unknown"}`);
      }
    } else {
      db.update(projectsTable)
        .set({ aiStatus: "not-requested", updatedAt: new Date() })
        .where(eq(projectsTable.id, project.id))
        .run();
    }

    if (control.cancelled) {
      await finalizeCancelled(job);
      return;
    }

    updateJob(job.id, {
      phase: "documenting",
      progress: 97,
      message: "Writing reconstruction package and reports",
    });
    try {
      const generated = await generateDocumentation(project.id);
      logJobEvent(job.id, "success", `Generated ${generated.files.length} package file(s)`);
    } catch (err) {
      logJobEvent(
        job.id,
        "warn",
        `Documentation generation failed: ${err instanceof Error ? err.message : "unknown"}. Evidence is still stored and can be regenerated.`,
      );
    }

    const finalCounters = refreshJobCounters(job.id, project.id, 100);
    updateJob(job.id, {
      status: "completed",
      phase: "completed",
      progress: 100,
      message:
        finalCounters.failed > 0
          ? `Completed with ${finalCounters.failed} failed page${finalCounters.failed === 1 ? "" : "s"}`
          : "Analysis complete",
      finishedAt: new Date(),
      error: null,
    });
    setProjectStatus(project.id, "completed");
    getDb()
      .update(projectsTable)
      .set({ expiresAt: new Date(Date.now() + 30 * 60 * 1000), updatedAt: new Date() })
      .where(eq(projectsTable.id, project.id))
      .run();
    logJobEvent(
      job.id,
      "success",
      `Analysis complete: ${finalCounters.analyzed} page(s) analysed in ${Math.round((Date.now() - startedAt) / 1000)}s`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (control.cancelled) {
      await finalizeCancelled(job);
      return;
    }
    const hint = /Executable doesn't exist|browserType\.launch/i.test(message)
      ? " Playwright's Chromium is missing — run `npx playwright install chromium` and retry."
      : "";
    updateJob(job.id, {
      status: "failed",
      phase: "failed",
      message: "Analysis failed",
      error: (message + hint).slice(0, 3000),
      finishedAt: new Date(),
    });
    setProjectStatus(project.id, "failed");
    logJobEvent(job.id, "error", `Analysis failed: ${message}`);
  } finally {
    if (control.closeBrowser) control.closeBrowser = null;
    await closeBrowser(browser);
  }
}

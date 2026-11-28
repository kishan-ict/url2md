import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDb } from "@/lib/db/client";
import { createProject, getProjectSummary } from "@/lib/projects";
import { latestJob } from "@/lib/jobs/controller";
import { packageDir, projectDir } from "@/lib/storage";
import { createExport } from "@/lib/docs/export";

const FIXTURE = "http://127.0.0.1:4321/";

let server: ChildProcess | null = null;
let dir = "";
let previous: Record<string, string | undefined> = {};
let projectId = "";

beforeAll(async () => {
  previous = {
    DATA_DIR: process.env.DATA_DIR,
    ALLOW_PRIVATE_TARGETS: process.env.ALLOW_PRIVATE_TARGETS,
    OLLAMA_URL: process.env.OLLAMA_URL,
  };

  // Reuse an already-running fixture server when present.
  const reachable = await fetch(FIXTURE).then((r) => r.ok).catch(() => false);
  if (!reachable) {
    server = spawn(process.execPath, ["scripts/fixture-server.mjs"], {
      cwd: process.cwd(),
      env: { ...process.env, FIXTURE_PORT: "4321" },
      stdio: "ignore",
    });
    for (let i = 0; i < 60; i++) {
      const ok = await fetch(FIXTURE).then((r) => r.ok).catch(() => false);
      if (ok) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  dir = fs.mkdtempSync(path.join(os.tmpdir(), "sitecraft-e2e-"));
  process.env.DATA_DIR = dir;
  process.env.ALLOW_PRIVATE_TARGETS = "1";
  process.env.OLLAMA_URL = "http://127.0.0.1:1";
  closeDb();
}, 60_000);

afterAll(() => {
  closeDb();
  server?.kill();
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

describe("full analysis pipeline", () => {
  it("crawls the fixture site and produces evidence, docs and a ZIP", async () => {
    const created = await createProject({
      url: FIXTURE,
      name: "Fixture site",
      options: {
        maxPages: 8,
        maxDepth: 3,
        concurrency: 2,
        analyzeMobile: true,
        captureScreenshots: true,
        downloadAssets: true,
        useSitemap: true,
        respectRobots: true,
        requestDelayMs: 50,
        useAi: false,
      },
    });
    projectId = created.project.id;

    const deadline = Date.now() + 150_000;
    let status = "queued";
    while (Date.now() < deadline) {
      const job = latestJob(projectId);
      status = job?.status ?? "queued";
      if (["completed", "failed", "cancelled"].includes(status)) break;
      await new Promise((resolve) => setTimeout(resolve, 750));
    }
    const job = latestJob(projectId);
    expect(job?.error ?? null).toBeNull();
    expect(status).toBe("completed");

    const summary = getProjectSummary(projectId);
    expect(summary.counts.analyzed).toBeGreaterThanOrEqual(5);
    expect(summary.counts.tokens).toBeGreaterThan(20);
    expect(summary.counts.components).toBeGreaterThan(0);
    expect(summary.counts.assets).toBeGreaterThan(0);

    const pkg = packageDir(projectId);
    for (const relative of [
      "README.md",
      "reports/site-summary.md",
      "reports/design-tokens.md",
      "tokens/tokens.json",
      "tokens/sitemap.json",
      "tokens/assets.json",
    ]) {
      expect(fs.existsSync(path.join(pkg, relative)), relative).toBe(true);
    }

    const screenshots = path.join(pkg, "screenshots", "desktop");
    expect(fs.readdirSync(screenshots).length).toBeGreaterThan(0);

    const exported = await createExport(projectId);
    expect(exported.status).toBe("ready");
    expect(exported.fileSize ?? 0).toBeGreaterThan(1000);
    expect(exported.path).toMatch(/^exports\/.+\.zip$/);
    expect(fs.existsSync(path.join(projectDir(projectId), exported.path!))).toBe(true);
  }, 180_000);
});

import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import fs from "node:fs/promises";
import path from "node:path";
import { createHostGuard } from "@/lib/security/ssrf";
import { extractPageEvidence } from "./extract-evidence";
import { attachApiCapture } from "./api-capture";
import { pageSlug, evidenceDir, packageDir } from "@/lib/storage";
import type { PageEvidence } from "@/types/evidence";
import type { CrawlOptions } from "@/lib/analysis-options";

export const DESKTOP_VIEWPORT = { width: 1440, height: 900 };
export const MOBILE_VIEWPORT = { width: 390, height: 844 };

const MOBILE_USER_AGENT =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

export async function launchBrowser(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    args: [
      "--disable-dev-shm-usage",
      "--force-color-profile=srgb",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
    ],
  });
}

export async function createInspectionContext(
  browser: Browser,
  kind: "desktop" | "mobile",
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: kind === "desktop" ? DESKTOP_VIEWPORT : MOBILE_VIEWPORT,
    userAgent: kind === "mobile" ? MOBILE_USER_AGENT : undefined,
    isMobile: kind === "mobile",
    hasTouch: kind === "mobile",
    deviceScaleFactor: 1,
    serviceWorkers: "block",
    acceptDownloads: false,
    permissions: [],
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
    javaScriptEnabled: true,
  });

  const guard = createHostGuard();
  await context.route("**/*", async (route) => {
    const request = route.request();
    let url: URL;
    try {
      url = new URL(request.url());
    } catch {
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    const safe = await guard(request.url());
    if (!safe) {
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    // Avoid pulling large media files; references are still extracted from the DOM.
    if (request.resourceType() === "media") {
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    await route.continue().catch(() => undefined);
  });

  context.on("download", (download) => {
    void download.cancel().catch(() => undefined);
  });
  context.on("page", (page) => {
    page.on("popup", (popup) => {
      void popup.close().catch(() => undefined);
    });
    page.on("dialog", (dialog) => {
      void dialog.dismiss().catch(() => undefined);
    });
  });

  return context;
}

async function autoScroll(page: Page, maxSteps = 12): Promise<void> {
  await page.evaluate(
    async ({ steps }) => {
      const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const height = Math.max(
        document.body?.scrollHeight ?? 0,
        document.documentElement.scrollHeight,
      );
      const step = Math.max(300, Math.floor(window.innerHeight * 0.85));
      for (let i = 0; i < steps; i++) {
        const y = i * step;
        if (y > height) break;
        window.scrollTo(0, y);
        await sleep(110);
      }
      window.scrollTo(0, 0);
      await sleep(120);
    },
    { steps: maxSteps },
  );
}

export interface ViewportCapture {
  evidence: PageEvidence;
  screenshotPath: string | null;
  htmlPath: string | null;
  viewport: "desktop" | "mobile";
}

export interface PageRenderResult {
  desktop: ViewportCapture;
  mobile: ViewportCapture | null;
  httpStatus: number | null;
  finalUrl: string;
  duplicates: string[];
}

export interface RenderPageOptions {
  projectId: string;
  pageId: string;
  projectUrl: string;
  options: CrawlOptions;
  signal?: AbortSignal;
  includeMobile: boolean;
}

async function waitForStable(page: Page, timeoutMs: number): Promise<void> {
  await page
    .waitForLoadState("networkidle", { timeout: Math.min(8_000, timeoutMs) })
    .catch(() => undefined);
  await page
    .evaluate(async () => {
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
      if (!fonts) return;
      await Promise.race([
        fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 3_000)),
      ]);
    })
    .catch(() => undefined);
  await page.waitForTimeout(250).catch(() => undefined);
}

async function captureScreenshot(
  page: Page,
  absolutePath: string,
  maxHeight: number,
): Promise<boolean> {
  try {
    const viewport = page.viewportSize() ?? DESKTOP_VIEWPORT;
    const pageHeight = await page.evaluate(() => Math.max(
      document.documentElement.scrollHeight,
      document.body?.scrollHeight ?? 0,
    ));
    const height = Math.min(Math.max(pageHeight, viewport.height), maxHeight);
    if (pageHeight > maxHeight) {
      await page.evaluate((top) => window.scrollTo(0, top), 0);
    }
    await page.screenshot({
      path: absolutePath,
      type: "jpeg",
      quality: 74,
      fullPage: true,
      animations: "disabled",
      caret: "hide",
      timeout: 30_000,
      clip:
        pageHeight > maxHeight
          ? { x: 0, y: 0, width: viewport.width, height }
          : undefined,
    });
    return true;
  } catch {
    try {
      await page.screenshot({
        path: absolutePath,
        type: "jpeg",
        quality: 74,
        fullPage: false,
        animations: "disabled",
        caret: "hide",
        timeout: 20_000,
      });
      return true;
    } catch {
      return false;
    }
  }
}

async function captureViewport(
  browser: Browser,
  url: string,
  viewport: "desktop" | "mobile",
  options: RenderPageOptions,
): Promise<ViewportCapture> {
  const context = await createInspectionContext(browser, viewport);
  const page = await context.newPage();
  const apiCapture = viewport === "desktop" ? attachApiCapture(page) : null;
  page.setDefaultTimeout(options.options.navigationTimeoutMs);
  page.setDefaultNavigationTimeout(options.options.navigationTimeoutMs);
  const slug = pageSlug(new URL(url).pathname, new URL(url).search);

  try {
    const response = await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: options.options.navigationTimeoutMs,
    });
    const status = response?.status() ?? null;
    await waitForStable(page, options.options.navigationTimeoutMs);
    await autoScroll(page).catch(() => undefined);
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
    await page.waitForTimeout(150).catch(() => undefined);

    const evidence = (await page.evaluate(extractPageEvidence, viewport)) as PageEvidence;
    evidence.url = url;
    evidence.finalUrl = page.url();
    if (apiCapture) {
      evidence.apiEndpoints = apiCapture.getEndpoints();
    }

    let screenshotPath: string | null = null;
    if (options.options.captureScreenshots) {
      const rel = `screenshots/${viewport}/${slug}.jpg`;
      const abs = path.join(packageDir(options.projectId), rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      const ok = await captureScreenshot(page, abs, options.options.maxScreenshotHeight);
      if (ok) {
        screenshotPath = rel;
      }
    }

    let htmlPath: string | null = null;
    try {
      const html = await page.content();
      const rel = `${slug}-${viewport}.html`;
      const abs = path.join(evidenceDir(options.projectId), rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, html.slice(0, 5 * 1024 * 1024), "utf8");
      htmlPath = rel;
    } catch {
      htmlPath = null;
    }

    if (status !== null) {
      (evidence as PageEvidence & { httpStatus?: number }).httpStatus = status;
    }
    return { evidence, screenshotPath, htmlPath, viewport };
  } finally {
    await page.close().catch(() => undefined);
    await context.close().catch(() => undefined);
  }
}

export async function renderPage(
  browser: Browser,
  options: RenderPageOptions,
): Promise<PageRenderResult> {
  if (options.signal?.aborted) throw new Error("Analysis cancelled");

  const desktop = await captureViewport(browser, options.projectUrl, "desktop", options);
  const httpStatus =
    (desktop.evidence as PageEvidence & { httpStatus?: number }).httpStatus ?? null;

  let mobile: ViewportCapture | null = null;
  if (options.includeMobile && options.options.analyzeMobile && !options.signal?.aborted) {
    try {
      mobile = await captureViewport(browser, options.projectUrl, "mobile", options);
    } catch {
      mobile = null;
    }
  }

  return {
    desktop,
    mobile,
    httpStatus,
    finalUrl: desktop.evidence.finalUrl,
    duplicates: [],
  };
}

export async function closeBrowser(browser: Browser | null): Promise<void> {
  if (!browser) return;
  try {
    await browser.close();
  } catch {
    // ignore
  }
}

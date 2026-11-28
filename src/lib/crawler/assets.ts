import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { safeFetch, UnsafeUrlError } from "@/lib/security/ssrf";
import { ensureProjectDirs, packageDir, slugify } from "@/lib/storage";
import { getDb } from "@/lib/db/client";
import { assets as assetsTable } from "@/lib/db/schema";
import type { AssetEvidence, PageEvidence } from "@/types/evidence";
import type { CrawlOptions } from "@/lib/analysis-options";

const CONTENT_TYPE_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "image/bmp": "bmp",
  "font/woff": "woff",
  "font/woff2": "woff2",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "application/font-woff": "woff",
  "application/font-woff2": "woff2",
  "application/x-font-ttf": "ttf",
  "application/x-font-opentype": "otf",
  "application/vnd.ms-fontobject": "eot",
};

const ALLOWED_EXT = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "avif",
  "gif",
  "svg",
  "ico",
  "bmp",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
]);

const CATEGORY_BY_KIND: Record<string, "images" | "logos" | "icons" | "fonts"> = {
  image: "images",
  background: "images",
  og: "images",
  logo: "logos",
  icon: "icons",
  favicon: "icons",
  svg: "icons",
  font: "fonts",
  video: "images",
};

export interface DownloadBudget {
  totalBytes: number;
  maxTotalBytes: number;
}

function extensionFromUrl(url: string): string | null {
  try {
    const ext = path.extname(new URL(url).pathname).replace(".", "").toLowerCase();
    return ALLOWED_EXT.has(ext) ? (ext === "jpeg" ? "jpg" : ext) : null;
  } catch {
    return null;
  }
}

function dedupeEvidenceAssets(evidenceAssets: AssetEvidence[]): AssetEvidence[] {
  const map = new Map<string, AssetEvidence>();
  const priority: Record<string, number> = {
    logo: 5,
    favicon: 4,
    icon: 3,
    font: 3,
    image: 2,
    background: 2,
    svg: 2,
    og: 1,
    video: 1,
  };
  for (const asset of evidenceAssets) {
    if (!asset.url) continue;
    const existing = map.get(asset.url);
    if (!existing || (priority[asset.kind] ?? 0) > (priority[existing.kind] ?? 0)) {
      map.set(asset.url, { ...asset, section: asset.section || existing?.section || "" });
    } else if (!existing.section && asset.section) {
      existing.section = asset.section;
    }
  }
  return [...map.values()].slice(0, 80);
}

export class AssetDownloader {
  private readonly cache = new Map<
    string,
    { localPath: string | null; sha256: string | null; fileSize: number | null; format: string | null; status: string; error: string | null; contentType: string | null }
  >();
  private readonly budget: DownloadBudget;

  constructor(
    private readonly projectId: string,
    private readonly options: CrawlOptions,
    private readonly waitForRateLimit: () => Promise<void> = async () => undefined,
  ) {
    this.budget = {
      totalBytes: 0,
      maxTotalBytes: options.maxTotalAssetBytes,
    };
  }

  get usedBytes(): number {
    return this.budget.totalBytes;
  }

  private licenseNote(evidence: PageEvidence): string {
    if (evidence.meta.licenseHrefs.length > 0) {
      return `Page declares a licence reference: ${evidence.meta.licenseHrefs.join(", ")}. Verify terms before reuse.`;
    }
    if (evidence.meta.robotsMeta.toLowerCase().includes("noimageindex")) {
      return "Page requests noimageindex. Verify usage rights before reuse.";
    }
    return "Licence unknown — verify usage rights before reuse.";
  }

  async processPage(pageId: string, evidence: PageEvidence): Promise<{ downloaded: number; failed: number; skipped: number }> {
    const db = getDb();
    await ensureProjectDirs(this.projectId);
    db.delete(assetsTable).where(eq(assetsTable.pageId, pageId)).run();

    const candidates = dedupeEvidenceAssets(evidence.assets).filter((asset) => {
      if (asset.kind === "video") return true;
      if (asset.inline && !asset.url.startsWith("data:") && !asset.url.startsWith("inline-svg:")) {
        return false;
      }
      // Ignore tracking pixels.
      if (
        asset.kind === "image" &&
        asset.displayedWidth > 0 &&
        asset.displayedWidth <= 2 &&
        asset.displayedHeight > 0 &&
        asset.displayedHeight <= 2
      ) {
        return false;
      }
      return true;
    });

    const results: { downloaded: number; failed: number; skipped: number } = {
      downloaded: 0,
      failed: 0,
      skipped: 0,
    };

    const rows: (typeof assetsTable.$inferInsert)[] = [];
    const licenseNote = this.licenseNote(evidence);

    const queue = [...candidates];
    const workerCount = Math.min(4, queue.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (queue.length > 0) {
        const asset = queue.shift();
        if (!asset) break;
        const row = await this.handleAsset(asset, pageId, licenseNote);
        if (row.downloadStatus === "downloaded") results.downloaded++;
        else if (row.downloadStatus === "failed") results.failed++;
        else results.skipped++;
        rows.push(row);
      }
    });
    await Promise.all(workers);

    if (rows.length > 0) {
      db.insert(assetsTable).values(rows).run();
    }
    return results;
  }

  private async handleAsset(
    asset: AssetEvidence,
    pageId: string,
    licenseNote: string,
  ): Promise<typeof assetsTable.$inferInsert> {
    const base = {
      id: crypto.randomUUID(),
      projectId: this.projectId,
      pageId,
      url: asset.url.slice(0, 4000),
      assetType: asset.kind,
      width: asset.width || null,
      height: asset.height || null,
      alt: asset.alt.slice(0, 500) || null,
      section: asset.section.slice(0, 200) || null,
      licenseNote,
      downloadStatus: "pending",
      localPath: null,
      fileSize: null,
      sha256: null,
      format: null,
      error: null,
    } satisfies typeof assetsTable.$inferInsert;

    if (asset.kind === "video") {
      return { ...base, downloadStatus: "reference", error: "Video reference only; not downloaded" };
    }
    if (asset.inline && asset.url.startsWith("inline-svg:")) {
      if (!this.options.downloadAssets) {
        return { ...base, downloadStatus: "skipped", error: "Asset downloads disabled" };
      }
      const hash = crypto.createHash("sha256").update(asset.sample + asset.url).digest("hex");
      const rel = `assets/icons/inline-${hash.slice(0, 12)}.svg`;
      const abs = path.join(packageDir(this.projectId), rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, asset.sample, "utf8");
      return {
        ...base,
        downloadStatus: "downloaded",
        localPath: rel,
        format: "svg",
        fileSize: Buffer.byteLength(asset.sample),
        sha256: hash,
      };
    }
    if (asset.url.startsWith("data:")) {
      return { ...base, downloadStatus: "inline", error: "Embedded data URI; not copied to disk" };
    }
    if (!this.options.downloadAssets) {
      return { ...base, downloadStatus: "skipped", error: "Asset downloads disabled" };
    }

    let parsed: URL;
    try {
      parsed = new URL(asset.url);
    } catch {
      return { ...base, downloadStatus: "failed", error: "Invalid asset URL" };
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ...base, downloadStatus: "failed", error: "Unsupported asset protocol" };
    }

    const cached = this.cache.get(asset.url);
    if (cached) {
      return {
        ...base,
        downloadStatus: cached.status,
        localPath: cached.localPath,
        fileSize: cached.fileSize,
        sha256: cached.sha256,
        format: cached.format,
        error: cached.error,
      };
    }

    const remaining = this.budget.maxTotalBytes - this.budget.totalBytes;
    if (remaining < 8 * 1024) {
      const row = { ...base, downloadStatus: "skipped", error: "Project asset budget exhausted" };
      this.cache.set(asset.url, { localPath: null, sha256: null, fileSize: null, format: null, status: "skipped", error: row.error, contentType: null });
      return row;
    }

    const cap = Math.min(this.options.maxAssetBytes, remaining);
    try {
      await this.waitForRateLimit();
      const response = await safeFetch(asset.url, {
        maxBytes: cap,
        timeoutMs: 20_000,
        userAgent:
          "Mozilla/5.0 (compatible; SitecraftIntel/1.0; +local-website-analysis)",
      });
      if (response.status < 200 || response.status >= 300) {
        const row = {
          ...base,
          downloadStatus: "failed",
          error: `HTTP ${response.status}`,
        };
        this.cache.set(asset.url, { localPath: null, sha256: null, fileSize: null, format: null, status: "failed", error: row.error, contentType: null });
        return row;
      }
      if (response.truncated) {
        const row = { ...base, downloadStatus: "failed", error: "Asset exceeds size limit" };
        this.cache.set(asset.url, { localPath: null, sha256: null, fileSize: null, format: null, status: "failed", error: row.error, contentType: null });
        return row;
      }
      const mime = response.contentType.split(";")[0].trim().toLowerCase();
      const isImage = mime.startsWith("image/");
      const isFont =
        mime.startsWith("font/") ||
        mime.includes("font") ||
        mime === "application/vnd.ms-fontobject";
      if (!isImage && !isFont) {
        const row = {
          ...base,
          downloadStatus: "failed",
          error: `Unsupported content type: ${mime || "unknown"}`,
        };
        this.cache.set(asset.url, { localPath: null, sha256: null, fileSize: null, format: null, status: "failed", error: row.error, contentType: mime });
        return row;
      }
      const ext = CONTENT_TYPE_EXT[mime] ?? extensionFromUrl(asset.url);
      if (!ext || !ALLOWED_EXT.has(ext)) {
        const row = { ...base, downloadStatus: "failed", error: "Unrecognized asset format" };
        this.cache.set(asset.url, { localPath: null, sha256: null, fileSize: null, format: null, status: "failed", error: row.error, contentType: mime });
        return row;
      }
      const sha = crypto.createHash("sha256").update(response.body).digest("hex");
      const category = CATEGORY_BY_KIND[asset.kind] ?? "images";
      const name = `${slugify(path.basename(new URL(asset.url).pathname).replace(/\.[^.]+$/, ""), "asset").slice(0, 40)}-${sha.slice(0, 10)}.${ext}`;
      const rel = `assets/${category}/${name}`;
      const abs = path.join(packageDir(this.projectId), rel);
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, response.body);
      this.budget.totalBytes += response.body.byteLength;
      const row = {
        ...base,
        downloadStatus: "downloaded",
        localPath: rel,
        fileSize: response.body.byteLength,
        sha256: sha,
        format: ext,
      };
      this.cache.set(asset.url, {
        localPath: rel,
        sha256: sha,
        fileSize: response.body.byteLength,
        format: ext,
        status: "downloaded",
        error: null,
        contentType: mime,
      });
      return row;
    } catch (err) {
      const message =
        err instanceof UnsafeUrlError
          ? err.message
          : err instanceof Error
            ? err.message.slice(0, 300)
            : "Download failed";
      const row = { ...base, downloadStatus: "failed", error: message };
      this.cache.set(asset.url, { localPath: null, sha256: null, fileSize: null, format: null, status: "failed", error: message, contentType: null });
      return row;
    }
  }
}

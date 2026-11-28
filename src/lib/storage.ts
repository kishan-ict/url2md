import path from "node:path";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";

export function dataDir(): string {
  const configured = process.env.DATA_DIR?.trim();
  return path.resolve(process.cwd(), configured && configured.length > 0 ? configured : "data");
}

export function databasePath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) return path.resolve(process.cwd(), configured);
  return path.join(dataDir(), "sitecraft.db");
}

export function projectsRoot(): string {
  return path.join(dataDir(), "projects");
}

export function projectDir(projectId: string): string {
  return path.join(projectsRoot(), projectId);
}

/** The reconstruction package root: `website-analysis/`. */
export function packageDir(projectId: string): string {
  return path.join(projectDir(projectId), "website-analysis");
}

/** Raw extraction evidence that is intentionally not part of the export package. */
export function evidenceDir(projectId: string): string {
  return path.join(projectDir(projectId), "evidence");
}

export async function ensureProjectDirs(projectId: string): Promise<void> {
  const pkg = packageDir(projectId);
  const dirs = [
    pkg,
    path.join(pkg, "pages"),
    path.join(pkg, "assets", "images"),
    path.join(pkg, "assets", "logos"),
    path.join(pkg, "assets", "icons"),
    path.join(pkg, "assets", "fonts"),
    path.join(pkg, "screenshots", "desktop"),
    path.join(pkg, "screenshots", "mobile"),
    evidenceDir(projectId),
  ];
  await Promise.all(dirs.map((d) => fs.mkdir(d, { recursive: true })));
}

export async function removeProjectDir(projectId: string): Promise<void> {
  const dir = projectDir(projectId);
  if (existsSync(dir)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/**
 * Resolve a user-supplied relative path inside a base directory.
 * Rejects absolute paths, drive letters, and traversal segments.
 */
export function safeResolve(base: string, relative: string): string {
  if (!relative || relative.includes("\0")) throw new Error("Invalid path");
  const cleaned = relative.replaceAll("\\", "/");
  if (cleaned.startsWith("/") || /^[a-zA-Z]:/.test(cleaned)) throw new Error("Invalid path");
  const resolvedBase = path.resolve(base);
  const resolved = path.resolve(resolvedBase, cleaned);
  const rel = path.relative(resolvedBase, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Path escapes project directory");
  return resolved;
}

export function slugify(input: string, fallback = "item"): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || fallback;
}

/** A stable, filename-safe slug for a URL path. */
export function pageSlug(pathname: string, search = ""): string {
  const normalized = pathname.replace(/\/+$/, "");
  let base = normalized
    .split("/")
    .filter(Boolean)
    .join("-")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    // Strip any file extension so `/about.html` slugs as `about`.
    .replace(/\.[a-zA-Z0-9]+$/, "");
  if (!base) base = "home";
  if (search && search !== "?") {
    const h = Buffer.from(search).toString("base64url").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 8);
    base = `${base}-${h}`;
  }
  return base.slice(0, 90) || "home";
}

export function exportTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

const CONTENT_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".bmp": "image/bmp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".zip": "application/zip",
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

export function contentTypeFor(filePath: string): string {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

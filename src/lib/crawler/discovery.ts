import { safeFetch, SafeFetchResult } from "@/lib/security/ssrf";
import { isPathAllowed, parseRobotsTxt, robotsCrawlDelayMs, type RobotsTxt } from "./robots";
import { dedupeKey, isAllowedByPatterns, looksLikePageUrl, normalizeUrl } from "./url";
import type { CrawlOptions } from "@/lib/analysis-options";

export interface RobotsLoadResult {
  robots: RobotsTxt | null;
  crawlDelayMs: number | null;
  fetched: boolean;
  error: string | null;
}

export async function loadRobotsTxt(origin: string): Promise<RobotsLoadResult> {
  try {
    const response: SafeFetchResult = await safeFetch(`${origin}/robots.txt`, {
      maxBytes: 512 * 1024,
      timeoutMs: 12_000,
    });
    if (response.status === 404 || response.status === 410) {
      return { robots: null, crawlDelayMs: null, fetched: false, error: null };
    }
    if (response.status < 200 || response.status >= 300) {
      return {
        robots: null,
        crawlDelayMs: null,
        fetched: false,
        error: `robots.txt returned HTTP ${response.status}`,
      };
    }
    const robots = parseRobotsTxt(response.body.toString("utf8"));
    return {
      robots,
      crawlDelayMs: robotsCrawlDelayMs(robots),
      fetched: true,
      error: null,
    };
  } catch (err) {
    return {
      robots: null,
      crawlDelayMs: null,
      fetched: false,
      error: err instanceof Error ? err.message : "Could not fetch robots.txt",
    };
  }
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)));
}

function extractLocs(xml: string): string[] {
  const locs: string[] = [];
  const regex = /<loc[^>]*>([\s\S]*?)<\/loc>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const value = decodeXmlEntities(match[1].trim());
    if (value) locs.push(value);
  }
  return locs;
}

export interface SitemapDiscoveryResult {
  urls: string[];
  sitemapsFetched: number;
  errors: string[];
  truncated: boolean;
}

/**
 * Reads robots-declared and conventional sitemaps. Sitemap indexes are
 * followed one level deep. Only same-origin page URLs are returned.
 */
export async function discoverSitemapUrls(
  origin: string,
  robots: RobotsTxt | null,
  options: CrawlOptions,
): Promise<SitemapDiscoveryResult> {
  const result: SitemapDiscoveryResult = {
    urls: [],
    sitemapsFetched: 0,
    errors: [],
    truncated: false,
  };
  if (!options.useSitemap) return result;

  const candidates = new Set<string>();
  for (const sitemap of robots?.sitemaps ?? []) {
    try {
      if (new URL(sitemap).origin === origin) candidates.add(sitemap);
    } catch {
      // ignore malformed sitemap declarations
    }
  }
  candidates.add(`${origin}/sitemap.xml`);

  const queue = [...candidates];
  const fetched = new Set<string>();
  const pageUrls = new Set<string>();
  let truncated = false;

  while (queue.length > 0 && fetched.size < 6 && pageUrls.size < 1000) {
    const sitemapUrl = queue.shift()!;
    if (fetched.has(sitemapUrl)) continue;
    fetched.add(sitemapUrl);
    try {
      const response = await safeFetch(sitemapUrl, {
        maxBytes: 4 * 1024 * 1024,
        timeoutMs: 20_000,
      });
      result.sitemapsFetched++;
      if (response.status < 200 || response.status >= 300) {
        if (response.status !== 404) result.errors.push(`${sitemapUrl}: HTTP ${response.status}`);
        continue;
      }
      if (response.truncated) {
        truncated = true;
      }
      const xml = response.body.toString("utf8").slice(0, 4 * 1024 * 1024);
      if (!xml.includes("<urlset") && !xml.includes("<sitemapindex")) {
        result.errors.push(`${sitemapUrl}: not a sitemap`);
        continue;
      }
      const isIndex = /<sitemapindex[\s>]/i.test(xml);
      for (const loc of extractLocs(xml)) {
        if (isIndex) {
          try {
            const child = new URL(loc, sitemapUrl);
            if (child.origin === origin) queue.push(child.toString());
          } catch {
            // ignore
          }
          continue;
        }
        try {
          const normalized = normalizeUrl(loc, sitemapUrl);
          if (normalized.origin !== origin) continue;
          if (!looksLikePageUrl(normalized.url)) continue;
          if (!isAllowedByPatterns(normalized.pathname + normalized.search, options)) continue;
          if (options.respectRobots && !isPathAllowed(robots, normalized.pathname + normalized.search)) {
            continue;
          }
          pageUrls.add(normalized.url);
          if (pageUrls.size >= 1000) break;
        } catch {
          // ignore malformed URLs
        }
      }
    } catch (err) {
      result.errors.push(`${sitemapUrl}: ${err instanceof Error ? err.message : "fetch failed"}`);
    }
  }

  result.urls = [...pageUrls];
  result.truncated = truncated || result.urls.length >= 1000;
  return result;
}

/**
 * Extracts crawlable, same-origin page links from rendered page evidence.
 */
export function collectInternalLinks(
  hrefs: string[],
  pageUrl: string,
  origin: string,
  options: CrawlOptions,
  robots: RobotsTxt | null,
): string[] {
  const base = (() => {
    try {
      return new URL(pageUrl);
    } catch {
      return null;
    }
  })();
  if (!base) return [];
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const href of hrefs) {
    try {
      if (/^(mailto:|tel:|javascript:|data:|blob:|#)/i.test(href)) continue;
      const normalized = normalizeUrl(href, pageUrl);
      if (normalized.origin !== origin) continue;
      if (!looksLikePageUrl(normalized.url)) continue;
      if (!isAllowedByPatterns(normalized.pathname + normalized.search, options)) continue;
      if (options.respectRobots && !isPathAllowed(robots, normalized.pathname + normalized.search)) {
        continue;
      }
      const key = dedupeKey(normalized);
      if (seen.has(key)) continue;
      seen.add(key);
      urls.push(normalized.url);
      if (urls.length >= 300) break;
    } catch {
      // skip relative/malformed links
    }
  }
  return urls;
}

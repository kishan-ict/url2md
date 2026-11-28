const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "gclid",
  "gclsrc",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "ref_src",
  "ref_url",
  "_ga",
  "yclid",
  "igshid",
  "vero_id",
  "oly_anon_id",
  "oly_enc_id",
]);

export interface NormalizedUrl {
  /** Original absolute URL (fragment and tracking params removed). */
  url: string;
  /** Canonical comparison key (sorted query, no trailing slash, lowercased host). */
  normalized: string;
  origin: string;
  hostname: string;
  pathname: string;
  search: string;
  isRoot: boolean;
}

export function normalizeUrl(input: string, base?: string): NormalizedUrl {
  let parsed: URL;
  try {
    parsed = base ? new URL(input, base) : new URL(input);
  } catch {
    throw new Error("Invalid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs containing credentials are not supported");
  }

  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith("utm_")) {
      parsed.searchParams.delete(key);
    }
  }

  const lowercaseHost = parsed.hostname.toLowerCase();
  const defaultPort =
    !parsed.port ||
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443");
  const host = defaultPort ? lowercaseHost : `${lowercaseHost}:${parsed.port}`;
  const pathname = parsed.pathname.replace(/\/{2,}/g, "/") || "/";
  const trimmedPath = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  const search = parsed.search;

  const normalized = `${parsed.protocol}//${host}${trimmedPath}${search}`;
  const display = `${parsed.protocol}//${host}${trimmedPath}${search}`;

  return {
    url: display,
    normalized,
    origin: `${parsed.protocol}//${host}`,
    hostname: lowercaseHost,
    pathname: trimmedPath,
    search,
    isRoot: trimmedPath === "/",
  };
}

/** Deterministic dedupe key that also ignores query parameter ordering. */
export function dedupeKey(url: NormalizedUrl): string {
  if (!url.search) return url.normalized;
  const params = new URLSearchParams(url.search);
  const sorted = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const query = new URLSearchParams(sorted).toString();
  return `${url.normalized.split("?")[0]}?${query}`;
}

export function isSameOrigin(origin: string, candidate: string): boolean {
  try {
    return new URL(candidate).origin === origin;
  } catch {
    return false;
  }
}

export function globToRegExp(pattern: string): RegExp {
  let out = "";
  for (const ch of pattern) {
    if (ch === "*") out += ".*";
    else if (ch === "?") out += ".";
    else out += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`, "i");
}

export function matchesPatterns(
  pathWithSearch: string,
  patterns: string[],
): boolean {
  if (!patterns.length) return false;
  return patterns.some((pattern) => {
    try {
      return globToRegExp(pattern).test(pathWithSearch);
    } catch {
      return false;
    }
  });
}

export function isAllowedByPatterns(pathWithSearch: string, options: {
  includePatterns: string[];
  excludePatterns: string[];
}): boolean {
  if (matchesPatterns(pathWithSearch, options.excludePatterns)) return false;
  if (options.includePatterns.length > 0) {
    return matchesPatterns(pathWithSearch, options.includePatterns);
  }
  return true;
}

const SKIP_EXTENSIONS =
  /\.(?:jpg|jpeg|png|gif|webp|avif|svg|ico|bmp|pdf|zip|rar|7z|tar|gz|mp4|mp3|wav|ogg|webm|mov|avi|woff2?|ttf|otf|eot|css|js|json|xml|txt|rss|atom|ics|vcf|docx?|xlsx?|pptx?)$/i;

export function looksLikePageUrl(url: string): boolean {
  try {
    const { pathname } = new URL(url);
    return !SKIP_EXTENSIONS.test(pathname);
  } catch {
    return false;
  }
}

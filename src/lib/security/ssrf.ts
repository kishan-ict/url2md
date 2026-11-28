import dns from "node:dns/promises";
import net from "node:net";

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export function privateTargetsAllowed(): boolean {
  return process.env.ALLOW_PRIVATE_TARGETS === "1";
}

const BLOCKED_HOSTNAMES = [
  "localhost",
  "metadata",
  "metadata.google.internal",
  "metadata.google.internal.",
  "instance-data",
  "instance-data.ec2.internal",
];

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

export function isPrivateIpv4(ip: string): boolean {
  const p = parseIpv4(ip);
  if (!p) return false;
  const [a, b] = p;
  if (a === 0) return true; // "this network"
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (p[2] === 0 || p[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && p[2] === 100) return true;
  if (a === 203 && b === 0 && p[2] === 113) return true;
  if (a === 100 && b === 100 && p[2] === 100 && p[3] === 200) return true; // Alibaba metadata
  if (a >= 224) return true; // multicast, reserved, broadcast
  if (a === 192 && b === 88 && p[2] === 99) return true; // 6to4 relay anycast
  return false;
}

export function isPrivateIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split("%")[0];
  if (ip === "::" || ip === "::1") return true;

  // IPv4-mapped / compatible forms
  const dotted = ip.match(/::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) return isPrivateIpv4(dotted[1]);
  const hexMapped = ip.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return isPrivateIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }

  const first = ip.split(":");
  const hextet = (index: number): number | null => {
    const value = first[index];
    if (!value) return null;
    const n = parseInt(value, 16);
    return Number.isNaN(n) ? null : n;
  };
  const h0 = hextet(0);
  const h1 = hextet(1);
  if (h0 === null) return true;
  if (h0 === 0 && (h1 === 0 || h1 === null)) return true; // ::/96 (compat)
  if ((h0 & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((h0 & 0xffc0) === 0xfe80) return true; // fe80::/10 link local
  if ((h0 & 0xff00) === 0xff00) return true; // multicast
  if (h0 === 0x2001 && h1 === 0x0db8) return true; // documentation
  if (h0 === 0x2001 && h1 === 0x0000) return true; // Teredo
  if (h0 === 0x2002) return true; // 6to4
  // Note: NAT64 well-known prefix (64:ff9b::/96) is a legitimate public address
  // range used for IPv6<->IPv4 translation; it is NOT itself private/reserved and
  // must not be blocked, otherwise public sites resolving over NAT64 fail checks.

  return false;
}

export function isPrivateIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family === 6) return isPrivateIpv6(ip);
  return true;
}

interface ResolvedAddress {
  address: string;
  family: number;
}

async function resolveHost(hostname: string): Promise<ResolvedAddress[]> {
  try {
    const results = await Promise.race([
      dns.lookup(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("DNS lookup timed out")), 5_000),
      ),
    ]);
    return results as ResolvedAddress[];
  } catch (err) {
    throw new UnsafeUrlError(
      `Could not resolve host "${hostname}": ${err instanceof Error ? err.message : "DNS failure"}`,
    );
  }
}

export interface SafetyResult {
  url: URL;
  addresses: string[];
}

/**
 * Validates protocol, credentials, hostname and every resolved IP address.
 * Throws UnsafeUrlError for anything that could reach a private network or
 * a cloud metadata service.
 */
export async function assertUrlSafety(input: string | URL): Promise<SafetyResult> {
  let url: URL;
  try {
    url = typeof input === "string" ? new URL(input) : new URL(input.toString());
  } catch {
    throw new UnsafeUrlError("Invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError("Only HTTP and HTTPS URLs are supported");
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("URLs containing credentials are not allowed");
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) throw new UnsafeUrlError("URL is missing a hostname");

  if (privateTargetsAllowed()) {
    return { url, addresses: [] };
  }

  if (
    BLOCKED_HOSTNAMES.includes(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".home.arpa")
  ) {
    throw new UnsafeUrlError(`Blocked hostname: ${hostname}`);
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new UnsafeUrlError(`Private or reserved IP address blocked: ${hostname}`);
    }
    return { url, addresses: [hostname] };
  }

  const resolved = await resolveHost(hostname);
  if (resolved.length === 0) throw new UnsafeUrlError(`Host did not resolve: ${hostname}`);
  for (const entry of resolved) {
    if (isPrivateIp(entry.address)) {
      throw new UnsafeUrlError(
        `Host "${hostname}" resolves to a private or reserved address (${entry.address})`,
      );
    }
  }
  return { url, addresses: resolved.map((r) => r.address) };
}

/**
 * Cached host checker for browser request interception. Hosts are re-checked
 * periodically so a rebound DNS answer is eventually caught.
 */
export function createHostGuard(ttlMs = 30_000) {
  const cache = new Map<string, { expires: number; safe: boolean; reason?: string }>();
  return async function isHostSafe(urlString: string): Promise<boolean> {
    let url: URL;
    try {
      url = new URL(urlString);
    } catch {
      return false;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    try {
      const key = url.hostname;
      const hit = cache.get(key);
      if (hit && hit.expires > Date.now()) return hit.safe;
      await assertUrlSafety(url);
      cache.set(key, { expires: Date.now() + ttlMs, safe: true });
      return true;
    } catch (err) {
      cache.set(url.hostname, {
        expires: Date.now() + ttlMs,
        safe: false,
        reason: err instanceof Error ? err.message : "unsafe",
      });
      return false;
    }
  };
}

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  method?: "GET" | "HEAD";
  userAgent?: string;
  headers?: Record<string, string>;
  maxRedirects?: number;
}

export interface SafeFetchResult {
  status: number;
  headers: Headers;
  body: Buffer;
  finalUrl: string;
  contentType: string;
  truncated: boolean;
}

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (compatible; SitecraftIntel/1.0; +local-website-analysis)";

/**
 * Fetch with SSRF validation on every redirect hop, a hard byte cap and timeout.
 */
export async function safeFetch(
  urlString: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const {
    maxBytes = 512 * 1024,
    timeoutMs = 15_000,
    method = "GET",
    userAgent = DEFAULT_USER_AGENT,
    headers = {},
    maxRedirects = 5,
  } = options;

  let current = urlString;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    await assertUrlSafety(current);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(current, {
        method,
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "user-agent": userAgent,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          ...headers,
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          return await readCapped(response, maxBytes, current);
        }
        if (hop === maxRedirects) throw new UnsafeUrlError("Too many redirects");
        current = new URL(location, current).toString();
        continue;
      }

      return await readCapped(response, maxBytes, current);
    } finally {
      clearTimeout(timer);
    }
  }
  throw new UnsafeUrlError("Too many redirects");
}

async function readCapped(
  response: Response,
  maxBytes: number,
  finalUrl: string,
): Promise<SafeFetchResult> {
  const contentType = response.headers.get("content-type") ?? "";
  const declared = Number(response.headers.get("content-length") ?? 0);
  let truncated = false;
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (response.body) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        const remaining = Math.max(0, maxBytes - (total - value.byteLength));
        chunks.push(value.subarray(0, remaining));
        truncated = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
  }
  return {
    status: response.status,
    headers: response.headers,
    body: Buffer.concat(chunks.map((c) => Buffer.from(c))),
    finalUrl,
    contentType,
    truncated: truncated || (declared > maxBytes && total === 0),
  };
}

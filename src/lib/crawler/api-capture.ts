import type { Page, Response } from "playwright";
import type { CapturedApiEndpoint } from "@/types/evidence";

const NOISE_DOMAINS = [
  "google-analytics.com",
  "googletagmanager.com",
  "doubleclick.net",
  "facebook.net",
  "facebook.com/tr",
  "hotjar.com",
  "segment.io",
  "segment.com",
  "sentry.io",
  "mixpanel.com",
  "clarity.ms",
  "amplitude.com",
  "newrelic.com",
  "datadoghq.com",
];

function isNoiseHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return NOISE_DOMAINS.some((d) => lower === d || lower.endsWith(`.${d}`));
}

function detectAuthHint(headers: Record<string, string>): string | null {
  const auth = headers["authorization"];
  if (auth) {
    const scheme = auth.split(/\s+/)[0];
    return scheme ? `Authorization: ${scheme}` : "Authorization";
  }
  if (headers["x-api-key"]) return "x-api-key";
  if (headers["x-auth-token"]) return "x-auth-token";
  return null;
}

export function attachApiCapture(page: Page, maxEndpoints = 50): {
  getEndpoints: () => CapturedApiEndpoint[];
} {
  const seen = new Map<string, CapturedApiEndpoint>();
  const pending: Promise<void>[] = [];

  const handler = (response: Response) => {
    if (seen.size >= maxEndpoints) return;
    const req = response.request();
    const resourceType = req.resourceType();
    if (resourceType !== "xhr" && resourceType !== "fetch") return;

    let parsed: URL;
    try {
      parsed = new URL(req.url());
    } catch {
      return;
    }
    if (isNoiseHost(parsed.hostname)) return;

    const method = req.method().toUpperCase();
    const key = `${method} ${parsed.origin}${parsed.pathname}`;
    if (seen.has(key)) return;

    const headers = req.headers();
    const contentType = response.headers()["content-type"] ?? "";
    const entry: CapturedApiEndpoint = {
      method,
      url: `${parsed.origin}${parsed.pathname}${parsed.search}`,
      host: parsed.hostname,
      pathname: parsed.pathname,
      status: response.status(),
      contentType: contentType.split(";")[0].trim(),
      authHint: detectAuthHint(headers),
      responseKeys: [],
    };
    seen.set(key, entry);

    if (contentType.includes("application/json")) {
      const p = response
        .json()
        .then((body: unknown) => {
          if (body && typeof body === "object" && !Array.isArray(body)) {
            entry.responseKeys = Object.keys(body as Record<string, unknown>).slice(0, 15);
          } else if (Array.isArray(body) && body.length > 0 && typeof body[0] === "object" && body[0] !== null) {
            entry.responseKeys = Object.keys(body[0] as Record<string, unknown>).slice(0, 15);
          }
        })
        .catch(() => undefined);
      pending.push(p);
    }
  };

  page.on("response", handler);

  return {
    getEndpoints: () => Array.from(seen.values()),
  };
}

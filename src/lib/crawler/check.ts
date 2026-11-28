import { assertUrlSafety, safeFetch, UnsafeUrlError } from "@/lib/security/ssrf";
import { normalizeUrl } from "./url";

export interface WebsiteCheckResult {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  title: string;
  description: string;
  contentType: string;
  responseTimeMs: number;
  error: string | null;
  normalizedUrl: string;
  origin: string;
}

export async function checkWebsite(input: string): Promise<WebsiteCheckResult> {
  const started = Date.now();
  let normalized;
  try {
    normalized = normalizeUrl(input);
    await assertUrlSafety(normalized.url);
  } catch (err) {
    return {
      ok: false,
      status: null,
      finalUrl: input,
      title: "",
      description: "",
      contentType: "",
      responseTimeMs: Date.now() - started,
      error:
        err instanceof UnsafeUrlError || err instanceof Error ? err.message : "Invalid URL",
      normalizedUrl: input,
      origin: "",
    };
  }

  try {
    const response = await safeFetch(normalized.url, {
      maxBytes: 512 * 1024,
      timeoutMs: 20_000,
      headers: { accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    });
    const contentType = response.contentType.split(";")[0].trim();
    const text = response.body.toString("utf8");
    const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = text.match(
      /<meta[^>]+name=["']description["'][^>]*content=["']([\s\S]*?)["']/i,
    );
    const title = titleMatch
      ? titleMatch[1].replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().slice(0, 300)
      : "";
    const description = descMatch ? descMatch[1].replace(/\s+/g, " ").trim().slice(0, 500) : "";
    let finalUrl = response.finalUrl;
    try {
      finalUrl = normalizeUrl(response.finalUrl).url;
    } catch {
      // keep raw final URL
    }
    const ok = response.status >= 200 && response.status < 400;
    return {
      ok,
      status: response.status,
      finalUrl,
      title,
      description,
      contentType,
      responseTimeMs: Date.now() - started,
      error: ok
        ? null
        : `The site responded with HTTP ${response.status}. The analysis may still work if the page is rendered client-side.`,
      normalizedUrl: normalized.url,
      origin: new URL(finalUrl).origin,
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      finalUrl: normalized.url,
      title: "",
      description: "",
      contentType: "",
      responseTimeMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Request failed",
      normalizedUrl: normalized.url,
      origin: normalized.origin,
    };
  }
}

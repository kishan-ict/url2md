import { describe, expect, it } from "vitest";
import {
  dedupeKey,
  globToRegExp,
  isAllowedByPatterns,
  isSameOrigin,
  looksLikePageUrl,
  matchesPatterns,
  normalizeUrl,
} from "@/lib/crawler/url";

describe("normalizeUrl", () => {
  it("normalizes host case, fragments and duplicate slashes", () => {
    const result = normalizeUrl("HTTPS://Example.COM//a//b/#section");
    expect(result.url).toBe("https://example.com/a/b");
    expect(result.origin).toBe("https://example.com");
    expect(result.pathname).toBe("/a/b");
  });

  it("removes tracking parameters and keeps meaningful query params", () => {
    const result = normalizeUrl("https://example.com/search?q=design&utm_source=x&fbclid=abc");
    expect(result.search).toBe("?q=design");
    expect(result.url).toBe("https://example.com/search?q=design");
  });

  it("rejects credentials and non-http protocols", () => {
    expect(() => normalizeUrl("https://user:pass@example.com")).toThrow(/credentials/);
    expect(() => normalizeUrl("ftp://example.com")).toThrow(/Only http/);
    expect(() => normalizeUrl("javascript:alert(1)")).toThrow(/Only http/);
  });

  it("treats root and trailing-slash paths as the same page", () => {
    expect(normalizeUrl("https://example.com/").pathname).toBe("/");
    expect(normalizeUrl("https://example.com/about/").pathname).toBe("/about");
    expect(normalizeUrl("https://example.com").isRoot).toBe(true);
  });
});

describe("dedupeKey", () => {
  it("ignores query parameter ordering", () => {
    const a = dedupeKey(normalizeUrl("https://example.com/?b=2&a=1"));
    const b = dedupeKey(normalizeUrl("https://example.com/?a=1&b=2"));
    expect(a).toBe(b);
  });

  it("keeps different query values distinct", () => {
    const a = dedupeKey(normalizeUrl("https://example.com/?page=1"));
    const b = dedupeKey(normalizeUrl("https://example.com/?page=2"));
    expect(a).not.toBe(b);
  });
});

describe("origin and pattern helpers", () => {
  it("compares origins", () => {
    expect(isSameOrigin("https://example.com", "https://example.com/a")).toBe(true);
    expect(isSameOrigin("https://example.com", "https://other.com/a")).toBe(false);
    expect(isSameOrigin("https://example.com", "not a url")).toBe(false);
  });

  it("converts globs into anchored regular expressions", () => {
    expect(globToRegExp("/docs/*").test("/docs/getting-started")).toBe(true);
    expect(globToRegExp("/docs/*").test("/blog/docs")).toBe(false);
    expect(globToRegExp("/blog/202?").test("/blog/2026")).toBe(true);
  });

  it("applies include and exclude patterns", () => {
    expect(matchesPatterns("/docs/a", ["/docs/*"])).toBe(true);
    expect(isAllowedByPatterns("/private/x", { includePatterns: [], excludePatterns: ["/private/*"] })).toBe(false);
    expect(isAllowedByPatterns("/blog/x", { includePatterns: ["/blog/*"], excludePatterns: [] })).toBe(true);
    expect(isAllowedByPatterns("/about", { includePatterns: ["/blog/*"], excludePatterns: [] })).toBe(false);
    expect(isAllowedByPatterns("/about", { includePatterns: [], excludePatterns: [] })).toBe(true);
  });

  it("filters non-page file extensions", () => {
    expect(looksLikePageUrl("https://example.com/about")).toBe(true);
    expect(looksLikePageUrl("https://example.com/photo.png")).toBe(false);
    expect(looksLikePageUrl("https://example.com/app.js")).toBe(false);
    expect(looksLikePageUrl("not a url")).toBe(false);
  });
});

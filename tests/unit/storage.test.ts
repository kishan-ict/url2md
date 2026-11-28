import { describe, expect, it } from "vitest";
import path from "node:path";
import {
  contentTypeFor,
  dataDir,
  pageSlug,
  safeResolve,
  slugify,
} from "@/lib/storage";

describe("safeResolve", () => {
  const base = path.resolve("C:/tmp/sitecraft-test");

  it("resolves normal relative paths", () => {
    expect(safeResolve(base, "assets/logo.svg")).toBe(path.join(base, "assets", "logo.svg"));
    expect(safeResolve(base, "assets\\logo.svg")).toBe(path.join(base, "assets", "logo.svg"));
  });

  it("rejects traversal, absolute paths and drive letters", () => {
    expect(() => safeResolve(base, "../secret.txt")).toThrow(/escapes/);
    expect(() => safeResolve(base, "assets/../../secret.txt")).toThrow(/escapes/);
    expect(() => safeResolve(base, "/etc/passwd")).toThrow(/Invalid path/);
    expect(() => safeResolve(base, "C:\\Windows\\win.ini")).toThrow(/Invalid path/);
    expect(() => safeResolve(base, "a\0b")).toThrow(/Invalid path/);
    expect(() => safeResolve(base, "")).toThrow(/Invalid path/);
  });
});

describe("slugs", () => {
  it("creates stable page slugs", () => {
    expect(pageSlug("/")).toBe("home");
    expect(pageSlug("/about/")).toBe("about");
    expect(pageSlug("/blog/post")).toBe("blog-post");
  });

  it("adds a query hash and stays filesystem safe", () => {
    const slug = pageSlug("/search", "?q=design");
    expect(slug.startsWith("search-")).toBe(true);
    expect(slug).toMatch(/^[a-zA-Z0-9._-]+$/);
    expect(pageSlug("/")).not.toBe(pageSlug("/search", "?q=design"));
  });

  it("slugifies arbitrary text with a fallback", () => {
    expect(slugify("  Hello, World!  ")).toBe("hello-world");
    expect(slugify("***", "fallback")).toBe("fallback");
  });
});

describe("storage helpers", () => {
  it("maps content types", () => {
    expect(contentTypeFor("a.png")).toBe("image/png");
    expect(contentTypeFor("a.SVG")).toBe("image/svg+xml");
    expect(contentTypeFor("a.unknown")).toBe("application/octet-stream");
  });

  it("resolves the data directory from cwd", () => {
    expect(dataDir()).toContain("data");
  });
});

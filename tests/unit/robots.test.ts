import { describe, expect, it } from "vitest";
import { isPathAllowed, parseRobotsTxt } from "@/lib/crawler/robots";

const sample = `
# comment
User-agent: *
Disallow: /private/
Allow: /private/public/
Disallow: /*.pdf$

User-agent: SitecraftIntel
Disallow: /no-bots
Crawl-delay: 2.5

Sitemap: https://example.com/sitemap.xml
Sitemap: https://example.com/news-sitemap.xml
`;

describe("parseRobotsTxt", () => {
  it("parses groups, rules, crawl delay and sitemaps", () => {
    const robots = parseRobotsTxt(sample);
    expect(robots.groups).toHaveLength(2);
    expect(robots.sitemaps).toEqual([
      "https://example.com/sitemap.xml",
      "https://example.com/news-sitemap.xml",
    ]);
    expect(robots.groups[1].agents).toEqual(["sitecraftintel"]);
    expect(robots.groups[1].crawlDelay).toBe(2.5);
  });

  it("ignores comments and malformed lines", () => {
    const robots = parseRobotsTxt("garbage\nUser-agent: *\nDisallow: /tmp # inline");
    expect(robots.groups[0].rules[0]).toEqual({ allow: false, path: "/tmp" });
  });

  it("treats an empty disallow as allow-all", () => {
    const robots = parseRobotsTxt("User-agent: *\nDisallow:");
    expect(robots.groups[0].rules).toHaveLength(0);
    expect(isPathAllowed(robots, "/anything")).toBe(true);
  });
});

describe("isPathAllowed", () => {
  const robots = parseRobotsTxt(sample);

  it("allows everything when no robots file exists", () => {
    expect(isPathAllowed(null, "/private/secret")).toBe(true);
    expect(isPathAllowed({ groups: [], sitemaps: [] }, "/private/secret")).toBe(true);
  });

  it("uses the most specific matching user-agent group", () => {
    expect(isPathAllowed(robots, "/no-bots", "SitecraftIntel")).toBe(false);
    // A non-matching specific group falls back to the wildcard group.
    expect(isPathAllowed(robots, "/no-bots", "OtherBot")).toBe(true);
    expect(isPathAllowed(robots, "/private/x", "OtherBot")).toBe(false);
  });

  it("uses longest-match semantics and allows ties", () => {
    expect(isPathAllowed(robots, "/private/public/page", "OtherBot")).toBe(true);
    expect(isPathAllowed(robots, "/private/secret", "OtherBot")).toBe(false);
    expect(isPathAllowed(robots, "/files/report.pdf", "OtherBot")).toBe(false);
    expect(isPathAllowed(robots, "/files/report.pdf?download=1", "OtherBot")).toBe(true);
  });

  it("does not apply the wildcard group when a specific group exists", () => {
    expect(isPathAllowed(robots, "/private/secret", "SitecraftIntel")).toBe(true);
    expect(isPathAllowed(robots, "/no-bots", "SitecraftIntel")).toBe(false);
  });
});

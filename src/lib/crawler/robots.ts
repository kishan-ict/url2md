export interface RobotsRule {
  allow: boolean;
  path: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay?: number;
}

export interface RobotsTxt {
  groups: RobotsGroup[];
  sitemaps: string[];
}

export function parseRobotsTxt(text: string): RobotsTxt {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let inRules = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (key === "user-agent") {
      if (!current || inRules) {
        current = { agents: [], rules: [] };
        groups.push(current);
        inRules = false;
      }
      current.agents.push(value.toLowerCase());
      continue;
    }
    if (key === "sitemap") {
      if (value) sitemaps.push(value);
      continue;
    }
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      inRules = true;
      if (value === "") continue; // empty Disallow means allow all
      current.rules.push({ allow: key === "allow", path: value });
      continue;
    }
    if (key === "crawl-delay") {
      inRules = true;
      const delay = Number(value);
      if (Number.isFinite(delay) && delay >= 0) current.crawlDelay = delay;
    }
  }
  return { groups, sitemaps };
}

function matchesAgent(agent: string, recordAgents: string[]): boolean {
  return recordAgents.some((a) => {
    if (a === "*") return true;
    return agent.toLowerCase().includes(a) && a.length > 0;
  });
}

function ruleToRegExp(rulePath: string): RegExp {
  let path = rulePath;
  const anchored = path.endsWith("$");
  if (anchored) path = path.slice(0, -1);
  let out = "";
  for (const ch of path) {
    if (ch === "*") out += ".*";
    else out += ch.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}${anchored ? "$" : ""}`);
}

/**
 * Longest-match robots.txt evaluation (Google semantics). An Allow rule wins a
 * tie with a Disallow rule of equal length. When no group matches the agent,
 * crawling is allowed.
 */
export function isPathAllowed(
  robots: RobotsTxt | null,
  pathWithSearch: string,
  userAgent = "SitecraftIntel",
): boolean {
  if (!robots || robots.groups.length === 0) return true;
  const agentLower = userAgent.toLowerCase();
  let bestSpecificity = -1;
  const matched: RobotsGroup[] = [];

  for (const group of robots.groups) {
    const specificities = group.agents
      .filter((a) => a !== "*" && a.length > 0 && agentLower.includes(a))
      .map((a) => a.length);
    const wildcard = group.agents.includes("*");
    const specificity = specificities.length ? Math.max(...specificities) : wildcard ? 0 : -1;
    if (specificity < 0) continue;
    if (specificity > bestSpecificity) {
      bestSpecificity = specificity;
      matched.length = 0;
      matched.push(group);
    } else if (specificity === bestSpecificity) {
      matched.push(group);
    }
  }

  if (matched.length === 0) return true;

  let best: { length: number; allow: boolean } | null = null;
  for (const group of matched) {
    for (const rule of group.rules) {
      if (!ruleToRegExp(rule.path).test(pathWithSearch)) continue;
      const length = rule.path.replace(/\$$/, "").length;
      if (
        !best ||
        length > best.length ||
        (length === best.length && rule.allow && !best.allow)
      ) {
        best = { length, allow: rule.allow };
      }
    }
  }
  return best ? best.allow : true;
}

export function robotsCrawlDelayMs(
  robots: RobotsTxt | null,
  userAgent = "SitecraftIntel",
): number | null {
  if (!robots) return null;
  const agentLower = userAgent.toLowerCase();
  for (const group of robots.groups) {
    if (matchesAgent(agentLower, group.agents) && group.crawlDelay !== undefined) {
      return Math.min(group.crawlDelay * 1000, 30_000);
    }
  }
  return null;
}

const CATEGORY_KEYWORDS: { category: string; words: string[] }[] = [
  { category: "contact", words: ["contact", "support", "get-in-touch", "reach-us"] },
  { category: "pricing", words: ["pricing", "plans", "pricing-plans", "cost"] },
  { category: "about", words: ["about", "company", "who-we-are", "story", "mission"] },
  { category: "services", words: ["services", "solutions", "what-we-do", "capabilities"] },
  { category: "blog", words: ["blog", "news", "insights", "articles", "journal", "post"] },
  { category: "docs", words: ["docs", "documentation", "guide", "help", "manual"] },
  { category: "product", words: ["product", "products", "shop", "store", "item", "collection"] },
  { category: "legal", words: ["privacy", "terms", "legal", "cookie", "imprint", "disclaimer"] },
  { category: "faq", words: ["faq", "questions", "frequently-asked"] },
  { category: "careers", words: ["careers", "jobs", "hiring"] },
];

export function categorizePage(url: string, title = "", headings: string[] = []): string {
  let pathname = "";
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.toLowerCase();
  }
  if (pathname === "/" || pathname === "") return "home";

  const haystack = `${pathname} ${title.toLowerCase()} ${headings.join(" ").toLowerCase()}`;
  for (const { category, words } of CATEGORY_KEYWORDS) {
    if (words.some((word) => haystack.includes(word))) return category;
  }
  return "other";
}

export const CATEGORY_LABELS: Record<string, string> = {
  home: "Home",
  about: "About",
  services: "Services",
  pricing: "Pricing",
  product: "Product",
  blog: "Blog",
  docs: "Docs",
  contact: "Contact",
  legal: "Legal",
  faq: "FAQ",
  careers: "Careers",
  other: "Other",
};

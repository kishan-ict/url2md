import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  components as componentsTable,
  designTokens as tokensTable,
  interactions as interactionsTable,
  pageSnapshots,
  pages as pagesTable,
  type ComponentRow,
  type DesignTokenRow,
} from "@/lib/db/schema";
import type {
  ColorUsage,
  PageEvidence,
  ResponsiveDiff,
  SectionNode,
  ValueCount,
} from "@/types/evidence";
import { colorName, isNeutralColor, parseHexColor, relativeLuminance } from "./color";

interface PageWithEvidence {
  pageId: string;
  url: string;
  title: string;
  desktop: PageEvidence;
  mobile: PageEvidence | null;
}

interface Freq {
  count: number;
  pages: Set<string>;
}

function addFreq(map: Map<string, Freq>, key: string, pageUrl: string, by = 1): void {
  if (!key) return;
  const entry = map.get(key) ?? { count: 0, pages: new Set<string>() };
  entry.count += by;
  entry.pages.add(pageUrl);
  map.set(key, entry);
}

function addValues(
  map: Map<string, Freq>,
  values: ValueCount[],
  pageUrl: string,
): void {
  for (const { value, count } of values) {
    if (!value || value === "normal" || value === "auto" || value === "none") continue;
    addFreq(map, value, pageUrl, count);
  }
}

function pxValue(value: string): number | null {
  const match = value.match(/^(-?\d+(?:\.\d+)?)px$/);
  return match ? Number(match[1]) : null;
}

function sortedByCount<T extends { count: number }>(items: T[], limit?: number): T[] {
  const sorted = [...items].sort((a, b) => b.count - a.count || 0);
  return limit ? sorted.slice(0, limit) : sorted;
}

interface TokenDraft {
  category: string;
  name: string;
  value: string;
  count: number;
  source: "measured" | "inferred";
  evidence: Record<string, unknown>;
}

function token(
  category: string,
  name: string,
  value: string,
  count: number,
  source: "measured" | "inferred",
  evidence: Record<string, unknown> = {},
): TokenDraft {
  return { category, name, value, count, source, evidence };
}

function pageList(freq: Freq | undefined, limit = 12): string[] {
  return freq ? [...freq.pages].slice(0, limit) : [];
}

function buildColorTokens(pages: PageWithEvidence[]): TokenDraft[] {
  const colors = new Map<string, { count: number; background: number; text: number; border: number; pages: Set<string> }>();
  for (const page of pages) {
    for (const color of page.desktop.styles.colors) {
      const entry = colors.get(color.value) ?? { count: 0, background: 0, text: 0, border: 0, pages: new Set<string>() };
      entry.count += color.count;
      entry.background += color.background;
      entry.text += color.text;
      entry.border += color.border;
      entry.pages.add(page.url);
      colors.set(color.value, entry);
    }
  }
  const all = [...colors.entries()]
    .map(([value, data]) => ({ value, ...data }))
    .filter((c) => parseHexColor(c.value) !== null);
  if (all.length === 0) return [];

  const tokens: TokenDraft[] = [];
  const palette = sortedByCount(all, 10);
  palette.forEach((color, index) => {
    tokens.push(
      token("color", `palette-${index + 1}`, color.value, color.count, "measured", {
        name: colorName(color.value),
        backgroundUses: color.background,
        textUses: color.text,
        borderUses: color.border,
        pages: [...color.pages].slice(0, 12),
      }),
    );
  });

  const backgrounds = all
    .filter((c) => c.background > 0 && parseHexColor(c.value)?.a === 1)
    .sort((a, b) => b.background - a.background);
  const background = backgrounds[0];
  if (background) {
    tokens.push(
      token("color", "background", background.value, background.background, "inferred", {
        rationale: "Most frequently applied background colour across analysed pages.",
        candidates: backgrounds.slice(0, 4).map((c) => ({ value: c.value, uses: c.background })),
        pages: [...background.pages].slice(0, 12),
        name: colorName(background.value),
      }),
    );
  }

  const surface = backgrounds.find(
    (c) =>
      c.value !== background?.value &&
      background &&
      Math.abs(relativeLuminance(parseHexColor(c.value)!) - relativeLuminance(parseHexColor(background.value)!)) > 0.04,
  );
  if (surface) {
    tokens.push(
      token("color", "surface", surface.value, surface.background, "inferred", {
        rationale: "Second most common distinct background colour — likely cards, panels or alternating sections.",
        pages: [...surface.pages].slice(0, 12),
        name: colorName(surface.value),
      }),
    );
  }

  const textColors = all.filter((c) => c.text > 0).sort((a, b) => b.text - a.text);
  if (textColors[0]) {
    const primary = textColors[0];
    tokens.push(
      token("color", "text", primary.value, primary.text, "inferred", {
        rationale: "Most frequently rendered text colour.",
        pages: [...primary.pages].slice(0, 12),
        name: colorName(primary.value),
      }),
    );
    const muted = textColors.find(
      (c) =>
        c.value !== primary.value &&
        background &&
        relativeLuminance(parseHexColor(c.value)!) >
          relativeLuminance(parseHexColor(background.value)!),
    );
    if (muted) {
      tokens.push(
        token("color", "text-muted", muted.value, muted.text, "inferred", {
          rationale: "Secondary text colour with lighter weight against the main background.",
          pages: [...muted.pages].slice(0, 12),
          name: colorName(muted.value),
        }),
      );
    }
  }

  const borderColor = all.filter((c) => c.border > 0).sort((a, b) => b.border - a.border)[0];
  if (borderColor) {
    tokens.push(
      token("color", "border", borderColor.value, borderColor.border, "inferred", {
        rationale: "Most frequent border colour.",
        pages: [...borderColor.pages].slice(0, 12),
      }),
    );
  }

  const accents = all
    .filter((c) => !isNeutralColor(c.value))
    .sort(
      (a, b) =>
        (b.background * 2 + b.text + b.border) - (a.background * 2 + a.text + a.border) ||
        b.count - a.count,
    );
  const accent = accents[0];
  if (accent) {
    tokens.push(
      token("color", "accent", accent.value, accent.count, "inferred", {
        rationale: "Most used non-neutral colour across text, backgrounds and borders.",
        candidates: accents.slice(0, 5).map((c) => ({ value: c.value, uses: c.count })),
        pages: [...accent.pages].slice(0, 12),
        name: colorName(accent.value),
      }),
    );
  }

  return tokens;
}

function buildTypographyTokens(pages: PageWithEvidence[]): TokenDraft[] {
  const tokens: TokenDraft[] = [];
  const families = new Map<string, { count: number; pages: Set<string>; maxSize: number }>();
  const sizes = new Map<string, Freq>();
  const weights = new Map<string, Freq>();
  const lineHeights = new Map<string, Freq>();
  const tracking = new Map<string, Freq>();
  let headingMax = 0;

  for (const page of pages) {
    const styles = page.desktop.styles;
    for (const font of styles.fonts) {
      const entry = families.get(font.family) ?? { count: 0, pages: new Set<string>(), maxSize: 0 };
      entry.count += font.count;
      entry.maxSize = Math.max(entry.maxSize, ...font.sizes, 0);
      entry.pages.add(page.url);
      families.set(font.family, entry);
    }
    addValues(sizes, styles.fontSizes, page.url);
    addValues(weights, styles.fontWeights, page.url);
    addValues(lineHeights, styles.lineHeights, page.url);
    addValues(tracking, styles.letterSpacings, page.url);
    const headingSizes = page.desktop.responsive.headingSizes;
    if (headingSizes) headingMax = Math.max(headingMax, headingSizes.max);
  }

  const familyList = [...families.entries()]
    .map(([family, data]) => ({ family, ...data }))
    .sort((a, b) => b.count - a.count);
  if (familyList[0]) {
    tokens.push(
      token("font", "family-body", familyList[0].family, familyList[0].count, "inferred", {
        rationale: "Font family used by the highest number of rendered text nodes.",
        pages: [...familyList[0].pages].slice(0, 12),
      }),
    );
  }
  const headingFamily = [...familyList].sort((a, b) => b.maxSize - a.maxSize)[0];
  if (headingFamily && headingFamily.family !== familyList[0]?.family) {
    tokens.push(
      token("font", "family-heading", headingFamily.family, headingFamily.count, "inferred", {
        rationale: "Font family with the largest rendered size — likely used for display headings.",
        pages: [...headingFamily.pages].slice(0, 12),
      }),
    );
  }

  const sizeEntries = [...sizes.entries()]
    .map(([value, freq]) => ({ value, ...freq, px: pxValue(value) ?? 0 }))
    .filter((s) => s.px >= 10 && s.px <= 160)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
    .sort((a, b) => a.px - b.px);
  if (sizeEntries.length > 0) {
    const body = [...sizeEntries].sort((a, b) => b.count - a.count)[0];
    tokens.push(
      token("font", "size-body", body.value, body.count, "inferred", {
        rationale: "Most frequently rendered text size.",
        pages: pageList(body),
      }),
    );
    sizeEntries.forEach((entry, index) => {
      tokens.push(
        token("font", `size-${index + 1}`, entry.value, entry.count, "measured", {
          px: entry.px,
          pages: pageList(entry),
        }),
      );
    });
  }
  if (headingMax > 0) {
    tokens.push(
      token("font", "size-heading", `${Math.round(headingMax)}px`, 1, "inferred", {
        rationale: "Largest h1/h2 size observed at the desktop viewport.",
      }),
    );
  }

  const weightEntries = [...weights.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .sort((a, b) => b.count - a.count);
  if (weightEntries[0]) {
    tokens.push(
      token("font", "weight-body", weightEntries[0].value, weightEntries[0].count, "inferred", {
        pages: pageList(weightEntries[0]),
      }),
    );
  }
  const bold = weightEntries.filter((w) => Number(w.value) >= 600).sort((a, b) => b.count - a.count)[0];
  if (bold) {
    tokens.push(
      token("font", "weight-bold", bold.value, bold.count, "measured", {
        pages: pageList(bold),
      }),
    );
  }

  [...lineHeights.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .forEach((entry, index) => {
      tokens.push(
        token("font", `line-height-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  [...tracking.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .filter((entry) => entry.value !== "normal")
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .forEach((entry, index) => {
      tokens.push(
        token("font", `letter-spacing-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  return tokens;
}

function buildSpacingTokens(pages: PageWithEvidence[]): TokenDraft[] {
  const tokens: TokenDraft[] = [];
  const spacing = new Map<string, Freq>();
  const radii = new Map<string, Freq>();
  const shadows = new Map<string, Freq>();
  const borders = new Map<string, Freq>();
  const containers = new Map<string, Freq>();
  const gradients = new Map<string, Freq>();
  const gaps = new Map<string, Freq>();

  for (const page of pages) {
    const styles = page.desktop.styles;
    addValues(spacing, styles.paddings, page.url);
    addValues(spacing, styles.margins, page.url);
    addValues(gaps, styles.gaps, page.url);
    addValues(radii, styles.radii, page.url);
    addValues(shadows, styles.shadows, page.url);
    addValues(borders, styles.borders, page.url);
    addValues(containers, styles.containers, page.url);
    addValues(gradients, styles.gradients, page.url);
  }

  const spacingEntries = [...spacing.entries()]
    .map(([value, freq]) => ({ value, ...freq, px: pxValue(value) }))
    .filter((s) => s.px !== null && s.px > 0 && s.px <= 160)
    .sort((a, b) => b.count - a.count)
    .slice(0, 14)
    .sort((a, b) => (a.px ?? 0) - (b.px ?? 0));
  spacingEntries.forEach((entry, index) => {
    tokens.push(
      token("spacing", `space-${index + 1}`, entry.value, entry.count, "measured", {
        px: entry.px,
        pages: pageList(entry),
      }),
    );
  });

  [...gaps.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .filter((entry) => entry.value !== "normal")
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .forEach((entry, index) => {
      tokens.push(
        token("layout", `gap-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  [...radii.entries()]
    .map(([value, freq]) => ({ value, ...freq, px: pxValue(value) }))
    .filter((entry) => entry.value !== "0px")
    .sort((a, b) => b.count - a.count)
    .slice(0, 8)
    .sort((a, b) => (a.px ?? 9999) - (b.px ?? 9999))
    .forEach((entry, index) => {
      tokens.push(
        token("radius", `radius-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  [...shadows.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .filter((entry) => entry.value !== "none")
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .forEach((entry, index) => {
      tokens.push(
        token("shadow", `shadow-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  [...borders.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .filter((entry) => !entry.value.startsWith("0px"))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .forEach((entry, index) => {
      tokens.push(
        token("border", `border-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  [...containers.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .forEach((entry, index) => {
      tokens.push(
        token("layout", `container-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  [...gradients.entries()]
    .map(([value, freq]) => ({ value, ...freq }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .forEach((entry, index) => {
      tokens.push(
        token("gradient", `gradient-${index + 1}`, entry.value, entry.count, "measured", {
          pages: pageList(entry),
        }),
      );
    });

  // Button and card styles, merged by signature.
  const buttons = new Map<string, { style: Record<string, unknown>; count: number; pages: Set<string> }>();
  const cards = new Map<string, { style: Record<string, unknown>; count: number; pages: Set<string> }>();
  for (const page of pages) {
    for (const button of page.desktop.styles.buttonStyles) {
      const key = `${button.backgroundColor}|${button.color}|${button.borderRadius}|${button.fontWeight}|${button.border}`;
      const entry = buttons.get(key) ?? {
        style: {
          backgroundColor: button.backgroundColor,
          color: button.color,
          borderRadius: button.borderRadius,
          padding: button.padding,
          border: button.border,
          fontFamily: button.fontFamily,
          fontSize: button.fontSize,
          fontWeight: button.fontWeight,
          boxShadow: button.boxShadow,
          transition: button.transition,
          sampleText: button.textSample,
        },
        count: 0,
        pages: new Set<string>(),
      };
      entry.count += button.count ?? 1;
      entry.pages.add(page.url);
      buttons.set(key, entry);
    }
    for (const card of page.desktop.styles.cardStyles) {
      const key = `${card.backgroundColor}|${card.borderRadius}|${card.boxShadow}|${card.border}`;
      const entry = cards.get(key) ?? {
        style: {
          backgroundColor: card.backgroundColor,
          border: card.border,
          borderRadius: card.borderRadius,
          boxShadow: card.boxShadow,
          padding: card.padding,
        },
        count: 0,
        pages: new Set<string>(),
      };
      entry.count += card.count ?? 1;
      entry.pages.add(page.url);
      cards.set(key, entry);
    }
  }

  const buttonList = [...buttons.values()].sort((a, b) => b.count - a.count);
  const filled = buttonList.filter((b) => b.style.backgroundColor && b.style.backgroundColor !== "transparent");
  const outline = buttonList.filter((b) => !b.style.backgroundColor || b.style.backgroundColor === "transparent");
  const chosenButtons: { name: string; entry: (typeof buttonList)[number] }[] = [];
  if (filled[0]) chosenButtons.push({ name: "primary", entry: filled[0] });
  if (filled[1]) chosenButtons.push({ name: "secondary", entry: filled[1] });
  if (outline[0]) chosenButtons.push({ name: "outline", entry: outline[0] });
  for (const { name, entry } of chosenButtons) {
    tokens.push(
      token("button", name, buttonSummary(entry.style), entry.count, "measured", {
        style: entry.style,
        pages: [...entry.pages].slice(0, 12),
        rationale: name === "primary" ? "Most used filled button style." : "Recurring button style.",
      }),
    );
  }

  [...cards.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .forEach((entry, index) => {
      tokens.push(
        token("card", index === 0 ? "default" : `variant-${index}`, cardSummary(entry.style), entry.count, "measured", {
          style: entry.style,
          pages: [...entry.pages].slice(0, 12),
        }),
      );
    });

  // CSS custom properties collected from accessible stylesheets.
  const cssVars = new Map<string, { value: string; count: number; pages: Set<string> }>();
  for (const page of pages) {
    for (const usage of page.desktop.styles.cssVariables) {
      const idx = usage.value.indexOf(":");
      if (idx <= 0) continue;
      const name = usage.value.slice(0, idx).trim();
      const value = usage.value.slice(idx + 1).trim();
      if (!name.startsWith("--")) continue;
      const key = `${name}=${value}`;
      const entry = cssVars.get(key) ?? { value, count: 0, pages: new Set<string>() };
      entry.count += usage.count;
      entry.pages.add(page.url);
      cssVars.set(key, entry);
    }
  }
  [...cssVars.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 30)
    .forEach(([key, entry]) => {
      const name = key.slice(0, key.indexOf("="));
      tokens.push(
        token("css-variable", name, entry.value.slice(0, 200), entry.count, "measured", {
          pages: [...entry.pages].slice(0, 12),
        }),
      );
    });

  return tokens;
}

function buttonSummary(style: Record<string, unknown>): string {
  const bg = typeof style.backgroundColor === "string" && style.backgroundColor ? style.backgroundColor : "transparent";
  const fg = typeof style.color === "string" && style.color ? style.color : "inherit";
  const radius = typeof style.borderRadius === "string" ? style.borderRadius : "";
  return `bg ${bg} · text ${fg}${radius ? ` · radius ${radius}` : ""}`;
}

function cardSummary(style: Record<string, unknown>): string {
  const bg = typeof style.backgroundColor === "string" ? style.backgroundColor : "";
  const radius = typeof style.borderRadius === "string" ? style.borderRadius : "";
  const shadow = typeof style.boxShadow === "string" && style.boxShadow !== "none" ? "shadow" : "";
  return [bg && `bg ${bg}`, radius && `radius ${radius}`, shadow].filter(Boolean).join(" · ") || "card";
}

// ---------------- Components ----------------

const SECTION_LABELS: Record<string, string> = {
  header: "Site header",
  nav: "Primary navigation",
  hero: "Hero section",
  features: "Feature grid",
  pricing: "Pricing section",
  testimonials: "Testimonials",
  faq: "FAQ section",
  cta: "Call to action",
  contact: "Contact section",
  form: "Form",
  footer: "Site footer",
  gallery: "Gallery",
  blog: "Article listing",
  stats: "Stats band",
  logos: "Logo strip",
  content: "Content section",
  aside: "Sidebar",
  section: "Content section",
};

function classifySection(node: SectionNode, page: PageWithEvidence): string {
  const tag = node.tag.toLowerCase();
  const haystack = `${node.heading} ${node.classes} ${node.id} ${node.textSample}`.toLowerCase();
  if (tag === "footer") return "footer";
  if (tag === "nav") return "nav";
  if (tag === "header") return "header";
  if (/(pricing|plans|plan-)/.test(haystack)) return "pricing";
  if (/(testimonial|review|customer stories|what our|trusted by)/.test(haystack)) return "testimonials";
  if (/(faq|frequently asked|questions)/.test(haystack)) return "faq";
  if (/(contact|get in touch|talk to)/.test(haystack)) return "contact";
  if (/(logo|client|brand|partner)/.test(haystack) && node.counts.images >= 3) return "logos";
  if (/(blog|news|articles|insights|journal)/.test(haystack)) return "blog";
  if (/(gallery|portfolio|work|showcase)/.test(haystack) && node.counts.images >= 3) return "gallery";
  if (/(stat|numbers|metric)/.test(haystack) && /\d/.test(node.textSample)) return "stats";
  if (/(feature|benefit|why choose|what you get|everything you need)/.test(haystack)) return "features";
  if (
    (node.headingLevel === 1 || node.depth === 0) &&
    node.counts.links + node.counts.buttons > 0 &&
    node.rect.height > 260 &&
    node.rect.y < 1200
  ) {
    return "hero";
  }
  if (node.counts.forms > 0) return "form";
  if (node.counts.buttons > 0 && /(get started|book|demo|try|start|contact us|sign up)/.test(haystack)) {
    return "cta";
  }
  if (tag === "aside") return "aside";
  if (node.heading) return "content";
  return "section";
}

function flattenOutline(nodes: SectionNode[], maxDepth = 4): SectionNode[] {
  const out: SectionNode[] = [];
  const walk = (list: SectionNode[]) => {
    for (const node of list) {
      out.push(node);
      if (node.depth < maxDepth && node.childSections.length) walk(node.childSections);
      if (out.length > 250) return;
    }
  };
  walk(nodes);
  return out;
}

interface ComponentDraft {
  type: string;
  name: string;
  source: "measured" | "documented";
  occurrences: number;
  pageCount: number;
  signature: string;
  selectorSample: string;
  htmlSample: string;
  styles: Record<string, unknown>;
}

function buildSectionComponents(pages: PageWithEvidence[]): ComponentDraft[] {
  const groups = new Map<
    string,
    {
      type: string;
      occurrences: number;
      pages: Set<string>;
      headings: string[];
      htmlSample: string;
      styles: Record<string, unknown>;
      signature: string;
      selector: string;
    }
  >();

  for (const page of pages) {
    const nodes = flattenOutline(page.desktop.outline);
    const seen = new Set<string>();
    for (const node of nodes) {
      if (node.rect.height < 60) continue;
      const type = classifySection(node, page);
      if (!node.heading && type === "section") continue;
      const keySeed = `${type}|${node.tag}|${node.headingLevel}|${Math.min(node.counts.images, 4)}|${Math.min(node.counts.buttons, 4)}`;
      if (seen.has(keySeed)) continue;
      seen.add(keySeed);
      const entry = groups.get(keySeed) ?? {
        type,
        occurrences: 0,
        pages: new Set<string>(),
        headings: [],
        htmlSample: "",
        styles: {
          minHeight: node.rect.height,
          backgroundColor: node.backgroundColor || undefined,
          backgroundImage: node.backgroundImage || undefined,
          counts: node.counts,
          tag: node.tag,
        },
        signature: node.signature,
        selector: node.id ? `#${node.id}` : `.${node.classes.split(".").filter(Boolean).slice(0, 2).join(".") || node.tag}`,
      };
      entry.occurrences += 1;
      entry.pages.add(page.url);
      if (node.heading && !entry.headings.includes(node.heading)) entry.headings.push(node.heading);
      if (!entry.htmlSample && node.htmlSample) entry.htmlSample = node.htmlSample;
      if (entry.styles.minHeight && node.rect.height < Number(entry.styles.minHeight)) {
        entry.styles.minHeight = node.rect.height;
      }
      groups.set(keySeed, entry);
    }
  }

  const byType = new Map<string, ComponentDraft[]>();
  for (const entry of groups.values()) {
    const label = SECTION_LABELS[entry.type] ?? "Section";
    const name = entry.headings[0]
      ? `${label}: ${entry.headings[0].slice(0, 54)}`
      : label;
    const list = byType.get(entry.type) ?? [];
    list.push({
      type: entry.type,
      name,
      source: "measured",
      occurrences: entry.occurrences,
      pageCount: entry.pages.size,
      signature: entry.signature,
      selectorSample: entry.selector,
      htmlSample: entry.htmlSample.slice(0, 1600),
      styles: {
        ...entry.styles,
        headings: entry.headings.slice(0, 5),
        pages: [...entry.pages].slice(0, 12),
      },
    });
    byType.set(entry.type, list);
  }

  const components: ComponentDraft[] = [];
  for (const [type, list] of byType) {
    list
      .sort((a, b) => b.pageCount - a.pageCount || b.occurrences - a.occurrences)
      .slice(0, 4)
      .forEach((component, index) => {
        components.push({
          ...component,
          name: index === 0 ? component.name : `${SECTION_LABELS[type] ?? "Section"} (variant ${index + 1})`,
        });
      });
  }
  return components;
}

function buildUiComponents(pages: PageWithEvidence[], tokens: TokenDraft[]): ComponentDraft[] {
  const components: ComponentDraft[] = [];

  const buttonTokens = tokens.filter((t) => t.category === "button");
  for (const btn of buttonTokens) {
    const style = btn.evidence.style as Record<string, unknown>;
    components.push({
      type: "button",
      name: `${btn.name[0].toUpperCase()}${btn.name.slice(1)} button`,
      source: "measured",
      occurrences: btn.count,
      pageCount: Array.isArray(btn.evidence.pages) ? (btn.evidence.pages as string[]).length : 1,
      signature: `button|${btn.name}`,
      selectorSample: "button, a[role=button]",
      htmlSample: `<button>${String(style.sampleText ?? "Button")}</button>`,
      styles: style,
    });
  }

  const cardTokens = tokens.filter((t) => t.category === "card");
  for (const card of cardTokens) {
    components.push({
      type: "card",
      name: card.name === "default" ? "Content card" : `Content card (${card.name})`,
      source: "measured",
      occurrences: card.count,
      pageCount: Array.isArray(card.evidence.pages) ? (card.evidence.pages as string[]).length : 1,
      signature: `card|${card.name}`,
      selectorSample: ".card, article",
      htmlSample: "<article class=\"card\">…</article>",
      styles: card.evidence.style as Record<string, unknown>,
    });
  }

  const navPages = pages.filter((p) => p.desktop.nav.present);
  if (navPages.length > 0) {
    const linkCounts = navPages.map((p) => p.desktop.nav.linkCount);
    const sticky = navPages.some((p) => p.desktop.nav.sticky);
    const toggle = navPages.some((p) => p.desktop.nav.hasToggle);
    components.push({
      type: "navigation",
      name: "Primary navigation",
      source: "measured",
      occurrences: navPages.length,
      pageCount: navPages.length,
      signature: "navigation|header",
      selectorSample: "header nav",
      htmlSample: navPages[0]?.desktop.nav.links
        ?.slice(0, 8)
        .map((l) => `<a href="${escapeHtml(l.href)}">${escapeHtml(l.text)}</a>`)
        .join("\n") ?? "",
      styles: {
        sticky,
        hasMobileToggle: toggle,
        averageLinkCount: Math.round(linkCounts.reduce((a, b) => a + b, 0) / linkCounts.length),
        links: navPages[0]?.desktop.nav.links.slice(0, 12) ?? [],
      },
    });
  }

  const formPages = pages.filter((p) => p.desktop.forms.length > 0);
  if (formPages.length > 0) {
    const fields = new Map<string, Freq>();
    for (const page of formPages) {
      for (const form of page.desktop.forms) {
        for (const field of form.fields) {
          addFreq(fields, field.type || "text", page.url);
        }
      }
    }
    components.push({
      type: "form",
      name: "Form",
      source: "measured",
      occurrences: formPages.reduce((sum, p) => sum + p.desktop.forms.length, 0),
      pageCount: formPages.length,
      signature: "form|default",
      selectorSample: "form",
      htmlSample: `<form>\n${[...fields.keys()].slice(0, 8).map((f) => `  <input type="${escapeHtml(f)}" />`).join("\n")}\n</form>`,
      styles: {
        fieldTypes: [...fields.entries()].map(([type, freq]) => ({ type, count: freq.count })),
        pages: formPages.map((p) => p.url).slice(0, 12),
      },
    });
  }

  return components;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------- Responsive diff ----------------

export function diffResponsive(desktop: PageEvidence, mobile: PageEvidence): ResponsiveDiff {
  const desktopVisibility = new Map(desktop.responsive.visibility.map((v) => [v.path, v]));
  const mobileVisibility = new Map(mobile.responsive.visibility.map((v) => [v.path, v]));
  const hiddenOnMobile: ResponsiveDiff["hiddenOnMobile"] = [];
  const hiddenOnDesktop: ResponsiveDiff["hiddenOnDesktop"] = [];

  for (const [path, entry] of desktopVisibility) {
    const mobileEntry = mobileVisibility.get(path);
    if (entry.visible && mobileEntry && !mobileEntry.visible) {
      hiddenOnMobile.push({ tag: entry.tag, path, text: entry.text.slice(0, 100) });
    }
    if (hiddenOnMobile.length >= 40) break;
  }
  for (const [path, entry] of mobileVisibility) {
    const desktopEntry = desktopVisibility.get(path);
    if (entry.visible && desktopEntry && !desktopEntry.visible) {
      hiddenOnDesktop.push({ tag: entry.tag, path, text: entry.text.slice(0, 100) });
    }
    if (hiddenOnDesktop.length >= 20) break;
  }

  const desktopNav = desktop.nav;
  const mobileNav = mobile.nav;
  const navChanged =
    desktopNav.linkCount !== mobileNav.linkCount ||
    desktopNav.sticky !== mobileNav.sticky ||
    mobileNav.hasToggle !== desktopNav.hasToggle;

  const notes: string[] = [];
  if (navChanged) notes.push("Navigation structure or visibility changes between desktop and mobile.");
  if (mobileNav.hasToggle) notes.push("A mobile menu toggle is exposed at 390px width.");
  if (hiddenOnMobile.length) notes.push(`${hiddenOnMobile.length} sampled elements are hidden on mobile.`);
  if (mobile.responsive.hasHorizontalOverflow) notes.push("Horizontal overflow detected at the mobile viewport.");
  if (desktop.responsive.hasHorizontalOverflow) notes.push("Horizontal overflow detected at the desktop viewport.");
  if (desktop.responsive.gridColumns[0] && mobile.responsive.gridColumns[0]) {
    const d = desktop.responsive.gridColumns[0].value;
    const m = mobile.responsive.gridColumns[0].value;
    if (d !== m) notes.push("Grid column definitions change at the mobile breakpoint.");
  }

  const headingSizeDesktop = desktop.responsive.headingSizes ?? { min: 0, max: 0 };
  const headingSizeMobile = mobile.responsive.headingSizes ?? { min: 0, max: 0 };

  return {
    hiddenOnMobile,
    hiddenOnDesktop,
    navChanged,
    desktopNavLinks: desktopNav.linkCount,
    mobileNavLinks: mobileNav.linkCount,
    headingSizeDesktop,
    headingSizeMobile,
    gridColumnsDesktop: desktop.responsive.gridColumns.slice(0, 5),
    gridColumnsMobile: mobile.responsive.gridColumns.slice(0, 5),
    overflowDesktop: desktop.responsive.hasHorizontalOverflow,
    overflowMobile: mobile.responsive.hasHorizontalOverflow,
    notes,
  };
}

// ---------------- Main aggregation ----------------

export interface AggregationResult {
  pages: number;
  tokens: number;
  components: number;
  interactions: number;
  responsiveDiffs: number;
}

export async function aggregateProject(projectId: string): Promise<AggregationResult> {
  const db = getDb();
  const pageRows = db.select().from(pagesTable).where(eq(pagesTable.projectId, projectId)).all();
  const snapshotRows = db
    .select()
    .from(pageSnapshots)
    .innerJoin(pagesTable, eq(pageSnapshots.pageId, pagesTable.id))
    .where(eq(pagesTable.projectId, projectId))
    .all();

  const snapshotsByPage = new Map<string, { desktop?: PageEvidence; mobile?: PageEvidence }>();
  for (const row of snapshotRows) {
    const snapshot = row.page_snapshots;
    const page = row.pages;
    if (page.status !== "analyzed") continue;
    const entry = snapshotsByPage.get(page.id) ?? {};
    try {
      const evidence = snapshot.evidenceJson as PageEvidence;
      if (snapshot.viewport === "desktop") entry.desktop = evidence;
      if (snapshot.viewport === "mobile") entry.mobile = evidence;
    } catch {
      // skip malformed evidence
    }
    snapshotsByPage.set(page.id, entry);
  }

  const pages: PageWithEvidence[] = [];
  for (const page of pageRows) {
    if (page.status !== "analyzed") continue;
    const snaps = snapshotsByPage.get(page.id);
    if (!snaps?.desktop) continue;
    pages.push({
      pageId: page.id,
      url: page.url,
      title: page.title ?? page.url,
      desktop: snaps.desktop,
      mobile: snaps.mobile ?? null,
    });
  }

  db.delete(tokensTable).where(eq(tokensTable.projectId, projectId)).run();
  db.delete(componentsTable).where(eq(componentsTable.projectId, projectId)).run();
  db.delete(interactionsTable).where(eq(interactionsTable.projectId, projectId)).run();

  const tokenDrafts = [
    ...buildColorTokens(pages),
    ...buildTypographyTokens(pages),
    ...buildSpacingTokens(pages),
  ];

  if (tokenDrafts.length > 0) {
    db.insert(tokensTable)
      .values(
        tokenDrafts.map((t) => ({
          id: crypto.randomUUID(),
          projectId,
          category: t.category,
          name: t.name,
          value: t.value.slice(0, 2000),
          count: t.count,
          source: t.source,
          evidenceJson: t.evidence,
        })),
      )
      .run();
  }

  const sectionComponents = buildSectionComponents(pages);
  const uiComponents = buildUiComponents(pages, tokenDrafts);
  const componentDrafts = [...uiComponents, ...sectionComponents].slice(0, 90);
  if (componentDrafts.length > 0) {
    db.insert(componentsTable)
      .values(
        componentDrafts.map((c) => ({
          id: crypto.randomUUID(),
          projectId,
          type: c.type,
          name: c.name.slice(0, 200),
          source: c.source,
          occurrences: c.occurrences,
          pageCount: c.pageCount,
          signature: c.signature.slice(0, 500),
          selectorSample: c.selectorSample,
          htmlSample: c.htmlSample.slice(0, 3000),
          stylesJson: c.styles,
          confidence: "deterministic",
        })),
      )
      .run();
  }

  let interactionCount = 0;
  const interactionRows: (typeof interactionsTable.$inferInsert)[] = [];
  for (const row of snapshotRows) {
    const page = row.pages;
    const snapshot = row.page_snapshots;
    if (page.status !== "analyzed") continue;
    const evidence = snapshot.evidenceJson as PageEvidence;
    for (const interaction of evidence.interactions) {
      interactionRows.push({
        id: crypto.randomUUID(),
        projectId,
        pageId: page.id,
        type: interaction.type,
        selector: interaction.selector?.slice(0, 500) ?? null,
        label: interaction.label?.slice(0, 300) ?? null,
        description: interaction.description?.slice(0, 2000) ?? null,
        evidenceJson: interaction.evidence,
        viewport: snapshot.viewport,
      });
      interactionCount++;
    }
  }
  if (interactionRows.length > 0) {
    db.insert(interactionsTable).values(interactionRows).run();
  }

  let responsiveDiffs = 0;
  for (const page of pages) {
    if (!page.mobile) continue;
    const diff = diffResponsive(page.desktop, page.mobile);
    db.update(pagesTable)
      .set({ responsiveJson: diff, updatedAt: new Date() })
      .where(and(eq(pagesTable.id, page.pageId), eq(pagesTable.projectId, projectId)))
      .run();
    responsiveDiffs++;
  }

  return {
    pages: pages.length,
    tokens: tokenDrafts.length,
    components: componentDrafts.length,
    interactions: interactionCount,
    responsiveDiffs,
  };
}

export function flattenComponentSections(outline: SectionNode[]): SectionNode[] {
  return flattenOutline(outline);
}

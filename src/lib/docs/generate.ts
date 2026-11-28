import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  analysisJobs,
  assets as assetsTable,
  components as componentsTable,
  designTokens,
  interactions as interactionsTable,
  pageSnapshots,
  pages as pagesTable,
  projects as projectsTable,
} from "@/lib/db/schema";
import { parseStoredAiSummary, type AiInterpretation } from "@/lib/ai/ollama";
import { CATEGORY_LABELS } from "@/lib/crawler/robots";
import {
  ensureProjectDirs,
  packageDir,
  pageSlug,
  safeResolve,
} from "@/lib/storage";
import type {
  PageEvidence,
  ResponsiveDiff,
  SectionNode,
} from "@/types/evidence";

export interface GeneratedPackage {
  files: string[];
  packagePath: string;
}

function fence(value: string, lang = ""): string {
  const safe = value.replace(/```/g, "'''");
  return `\`\`\`${lang}\n${safe}\n\`\`\``;
}

function inline(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function iso(value: Date | null | undefined): string {
  if (!value) return "";
  try {
    return new Date(value).toISOString();
  } catch {
    return "";
  }
}

function sectionTree(nodes: SectionNode[], depth = 0, maxDepth = 4): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    if (depth > maxDepth) break;
    const indent = "  ".repeat(depth);
    const kind = node.role || node.tag;
    const heading = node.heading ? `“${node.heading}”` : "(no heading)";
    lines.push(
      `${indent}- **${node.tag}** (${kind}) ${heading} — ${node.counts.links} links, ${node.counts.images} media, ${node.counts.buttons} buttons`,
    );
    if (node.childSections.length) {
      lines.push(...sectionTree(node.childSections, depth + 1, maxDepth));
    }
  }
  return lines;
}

interface ProjectBundle {
  project: typeof projectsTable.$inferSelect;
  pages: (typeof pagesTable.$inferSelect)[];
  snapshots: Map<string, { desktop?: typeof pageSnapshots.$inferSelect; mobile?: typeof pageSnapshots.$inferSelect }>;
  tokens: (typeof designTokens.$inferSelect)[];
  components: (typeof componentsTable.$inferSelect)[];
  interactions: (typeof interactionsTable.$inferSelect)[];
  assets: (typeof assetsTable.$inferSelect)[];
  job: typeof analysisJobs.$inferSelect | null;
  ai: AiInterpretation | null;
}

function loadProjectBundle(projectId: string): ProjectBundle {
  const db = getDb();
  const project = db.select().from(projectsTable).where(eq(projectsTable.id, projectId)).get();
  if (!project) throw new Error("Project not found");
  const pages = db
    .select()
    .from(pagesTable)
    .where(eq(pagesTable.projectId, projectId))
    .orderBy(asc(pagesTable.depth), asc(pagesTable.url))
    .all();
  const snapshotRows = db
    .select()
    .from(pageSnapshots)
    .innerJoin(pagesTable, eq(pageSnapshots.pageId, pagesTable.id))
    .where(eq(pagesTable.projectId, projectId))
    .all();
  const snapshots = new Map<string, { desktop?: typeof pageSnapshots.$inferSelect; mobile?: typeof pageSnapshots.$inferSelect }>();
  for (const row of snapshotRows) {
    const entry = snapshots.get(row.pages.id) ?? {};
    if (row.page_snapshots.viewport === "desktop") entry.desktop = row.page_snapshots;
    if (row.page_snapshots.viewport === "mobile") entry.mobile = row.page_snapshots;
    snapshots.set(row.pages.id, entry);
  }
  const tokens = db
    .select()
    .from(designTokens)
    .where(eq(designTokens.projectId, projectId))
    .orderBy(asc(designTokens.category), desc(designTokens.count))
    .all();
  const components = db
    .select()
    .from(componentsTable)
    .where(eq(componentsTable.projectId, projectId))
    .orderBy(desc(componentsTable.pageCount), desc(componentsTable.occurrences))
    .all();
  const interactions = db
    .select()
    .from(interactionsTable)
    .where(eq(interactionsTable.projectId, projectId))
    .orderBy(asc(interactionsTable.type))
    .all();
  const assets = db
    .select()
    .from(assetsTable)
    .where(eq(assetsTable.projectId, projectId))
    .orderBy(asc(assetsTable.assetType), asc(assetsTable.url))
    .all();
  const job =
    db
      .select()
      .from(analysisJobs)
      .where(eq(analysisJobs.projectId, projectId))
      .orderBy(desc(analysisJobs.createdAt))
      .limit(1)
      .get() ?? null;
  return {
    project,
    pages,
    snapshots,
    tokens,
    components,
    interactions,
    assets,
    job,
    ai: parseStoredAiSummary(project.aiSummary),
  };
}

function evidenceFor(bundle: ProjectBundle, pageId: string): PageEvidence | null {
  const snap = bundle.snapshots.get(pageId)?.desktop;
  if (!snap) return null;
  try {
    return snap.evidenceJson as PageEvidence;
  } catch {
    return null;
  }
}

function groupTokens(tokens: (typeof designTokens.$inferSelect)[]): Record<string, { name: string; value: string; count: number; source: string }[]> {
  const groups: Record<string, { name: string; value: string; count: number; source: string }[]> = {};
  for (const token of tokens) {
    const list = groups[token.category] ?? [];
    list.push({ name: token.name, value: token.value, count: token.count, source: token.source });
    groups[token.category] = list;
  }
  return groups;
}

function tokenValue(bundle: ProjectBundle, category: string, name: string): string | null {
  return bundle.tokens.find((t) => t.category === category && t.name === name)?.value ?? null;
}

function buildSitemapJson(bundle: ProjectBundle): string {
  const categories: Record<string, number> = {};
  for (const page of bundle.pages) {
    categories[page.category] = (categories[page.category] ?? 0) + 1;
  }
  return JSON.stringify(
    {
      project: {
        id: bundle.project.id,
        name: bundle.project.name,
        url: bundle.project.url,
        origin: bundle.project.origin,
      },
      generatedAt: new Date().toISOString(),
      counts: {
        total: bundle.pages.length,
        analyzed: bundle.pages.filter((p) => p.status === "analyzed").length,
        failed: bundle.pages.filter((p) => p.status === "failed").length,
        duplicates: bundle.pages.filter((p) => p.duplicateOf).length,
      },
      categories,
      pages: bundle.pages.map((p) => {
        const evidence = evidenceFor(bundle, p.id);
        return {
          url: p.url,
          path: p.path,
          title: p.title ?? "",
          category: p.category,
          categoryLabel: CATEGORY_LABELS[p.category] ?? p.category,
          depth: p.depth,
          status: p.status,
          httpStatus: p.httpStatus,
          canonicalUrl: p.canonicalUrl,
          duplicateOf: p.duplicateOf,
          discoveredFrom: p.discoveredFrom,
          analyzedAt: iso(p.analyzedAt),
          seo: evidence
            ? {
                description: evidence.meta.description,
                h1: evidence.meta.h1,
                h2: evidence.meta.h2.slice(0, 10),
                wordCount: evidence.meta.wordCount,
                jsonLdTypes: evidence.meta.jsonLdTypes,
              }
            : null,
          responsive: p.responsiveJson ?? null,
        };
      }),
    },
    null,
    2,
  );
}

function buildAssetManifest(bundle: ProjectBundle): string {
  const pageById = new Map(bundle.pages.map((p) => [p.id, p]));
  const deduped = new Map<string, {
    url: string;
    type: string;
    format: string | null;
    width: number | null;
    height: number | null;
    fileSize: number | null;
    localPath: string | null;
    downloadStatus: string;
    sha256: string | null;
    alt: string | null;
    section: string | null;
    license: string | null;
    error: string | null;
    pages: string[];
  }>();

  for (const asset of bundle.assets) {
    const key = asset.localPath ?? asset.url;
    const page = asset.pageId ? pageById.get(asset.pageId) : null;
    const existing = deduped.get(key);
    if (existing) {
      if (page && !existing.pages.includes(page.url)) existing.pages.push(page.url);
      continue;
    }
    deduped.set(key, {
      url: asset.url,
      type: asset.assetType,
      format: asset.format,
      width: asset.width,
      height: asset.height,
      fileSize: asset.fileSize,
      localPath: asset.localPath,
      downloadStatus: asset.downloadStatus,
      sha256: asset.sha256,
      alt: asset.alt,
      section: asset.section,
      license: asset.licenseNote,
      error: asset.error,
      pages: page ? [page.url] : [],
    });
  }

  const assets = [...deduped.values()];
  const counts: Record<string, number> = {};
  for (const asset of assets) counts[asset.downloadStatus] = (counts[asset.downloadStatus] ?? 0) + 1;

  return JSON.stringify(
    {
      project: { name: bundle.project.name, url: bundle.project.url },
      generatedAt: new Date().toISOString(),
      counts: { total: assets.length, ...counts },
      note: "Asset licensing is unknown unless a licence reference was declared by the analysed page. Verify rights before reuse.",
      assets,
    },
    null,
    2,
  );
}

function buildDesignTokensJson(bundle: ProjectBundle): string {
  const groups = groupTokens(bundle.tokens);
  const byCategory = (category: string) => groups[category] ?? [];
  return JSON.stringify(
    {
      project: { name: bundle.project.name, url: bundle.project.url },
      generatedAt: new Date().toISOString(),
      evidence: {
        viewports: ["desktop 1440x900", ...(bundle.pages.some((p) => bundle.snapshots.get(p.id)?.mobile) ? ["mobile 390x844"] : [])],
        pagesAnalysed: bundle.pages.filter((p) => p.status === "analyzed").length,
        source: "Computed styles measured in Chromium via Playwright.",
        measuredVsInferred:
          "Tokens marked 'measured' are aggregated observations. Tokens marked 'inferred' assign a semantic role (e.g. accent) to measured values using documented heuristics.",
      },
      colors: byCategory("color"),
      typography: {
        families: byCategory("font").filter((t) => t.name.startsWith("family")),
        sizes: byCategory("font").filter((t) => t.name.startsWith("size")),
        weights: byCategory("font").filter((t) => t.name.startsWith("weight")),
        lineHeights: byCategory("font").filter((t) => t.name.startsWith("line-height")),
        letterSpacing: byCategory("font").filter((t) => t.name.startsWith("letter-spacing")),
      },
      spacing: byCategory("spacing"),
      radius: byCategory("radius"),
      shadow: byCategory("shadow"),
      border: byCategory("border"),
      layout: byCategory("layout"),
      gradients: byCategory("gradient"),
      buttons: byCategory("button"),
      cards: byCategory("card"),
      cssVariables: byCategory("css-variable"),
      rawTokens: bundle.tokens.map((t) => ({
        category: t.category,
        name: t.name,
        value: t.value,
        count: t.count,
        source: t.source,
        evidence: t.evidenceJson,
      })),
    },
    null,
    2,
  );
}

function buildDesignSystemMd(bundle: ProjectBundle): string {
  const groups = groupTokens(bundle.tokens);
  const lines: string[] = [
    `# Design System — ${bundle.project.name}`,
    "",
    `Measured from ${bundle.pages.filter((p) => p.status === "analyzed").length} rendered page(s) at 1440×900${bundle.pages.some((p) => bundle.snapshots.get(p.id)?.mobile) ? " and 390×844" : ""}.`,
    "Values marked **inferred** are semantic roles assigned to measured values; raw values are marked **measured**.",
    "",
  ];

  const colors = groups.color ?? [];
  if (colors.length) {
    lines.push("## Colour tokens", "", "| Token | Value | Usage | Source |", "| --- | --- | --- | --- |");
    for (const color of colors) {
      lines.push(`| \`${color.name}\` | \`${color.value}\` | ${color.count} | ${color.source} |`);
    }
    lines.push("");
    const palette = colors.filter((c) => c.name.startsWith("palette"));
    if (palette.length) {
      lines.push("### Palette", "");
      for (const color of palette) lines.push(`- \`${color.value}\` — used ${color.count}×`);
      lines.push("");
    }
  }

  if ((groups.font ?? []).length) {
    lines.push("## Typography", "", "| Token | Value | Usage | Source |", "| --- | --- | --- | --- |");
    for (const font of groups.font ?? []) {
      lines.push(`| \`${font.name}\` | ${inline(font.value)} | ${font.count} | ${font.source} |`);
    }
    lines.push("");
  }

  if ((groups.spacing ?? []).length) {
    lines.push("## Spacing scale", "", "| Token | Value | Usage |", "| --- | --- | --- |");
    for (const space of groups.spacing ?? []) {
      lines.push(`| \`${space.name}\` | ${space.value} | ${space.count} |`);
    }
    lines.push("");
  }

  for (const [key, title] of [
    ["radius", "Border radius"],
    ["shadow", "Shadows"],
    ["border", "Borders"],
    ["layout", "Layout"],
    ["gradient", "Gradients"],
  ] as const) {
    const entries = groups[key] ?? [];
    if (!entries.length) continue;
    lines.push(`## ${title}`, "", "| Token | Value | Usage |", "| --- | --- | --- |");
    for (const entry of entries) {
      lines.push(`| \`${entry.name}\` | ${inline(entry.value)} | ${entry.count} |`);
    }
    lines.push("");
  }

  for (const [key, title] of [
    ["button", "Buttons"],
    ["card", "Cards"],
  ] as const) {
    const entries = bundle.tokens.filter((t) => t.category === key);
    if (!entries.length) continue;
    lines.push(`## ${title}`, "");
    for (const entry of entries) {
      const evidence = entry.evidenceJson as { style?: Record<string, unknown>; pages?: string[] } | null;
      lines.push(`### ${entry.name}`, "", `- Summary: \`${entry.value}\``, `- Observed usage: ${entry.count}`);
      if (evidence?.style) lines.push("", fence(JSON.stringify(evidence.style, null, 2), "json"));
      lines.push("");
    }
  }

  if ((groups["css-variable"] ?? []).length) {
    lines.push("## CSS custom properties", "", "Declared in accessible stylesheets. These are the site's own variable names.", "");
    lines.push("| Variable | Value |", "| --- | --- |");
    for (const variable of (groups["css-variable"] ?? []).slice(0, 40)) {
      lines.push(`| \`${variable.name}\` | \`${inline(variable.value)}\` |`);
    }
    lines.push("");
  }

  return lines.join("\n");
}

function buildComponentsMd(bundle: ProjectBundle): string {
  const lines: string[] = [
    `# Components — ${bundle.project.name}`,
    "",
    "Components are deterministic groupings of repeated sections and UI patterns observed across analysed pages. Occurrence counts are measured; no component was inferred without evidence.",
    "",
  ];

  const byType = new Map<string, typeof bundle.components>();
  for (const component of bundle.components) {
    const list = byType.get(component.type) ?? [];
    list.push(component);
    byType.set(component.type, list);
  }

  for (const [type, list] of [...byType.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`## ${type[0].toUpperCase()}${type.slice(1)}`, "");
    for (const component of list) {
      lines.push(`### ${component.name}`, "");
      lines.push(
        `- Occurrences: **${component.occurrences}** across **${component.pageCount}** page(s)`,
        `- Source: ${component.source} · confidence: ${component.confidence}`,
        `- Structural signature: \`${inline(component.signature).slice(0, 200)}\``,
      );
      if (component.selectorSample) lines.push(`- Sample selector: \`${inline(component.selectorSample)}\``);
      lines.push("");
      if (component.stylesJson && Object.keys(component.stylesJson as object).length > 0) {
        lines.push("**Observed styles / structure**", "", fence(JSON.stringify(component.stylesJson, null, 2), "json"), "");
      }
      if (component.htmlSample) {
        lines.push("**Representative markup (truncated, scripts removed)**", "", fence(component.htmlSample, "html"), "");
      }
      if (component.interpretation) {
        lines.push("**AI interpretation**", "", component.interpretation, "");
      }
    }
  }

  return lines.join("\n");
}

function buildInteractionsMd(bundle: ProjectBundle): string {
  const lines: string[] = [
    `# Interactions — ${bundle.project.name}`,
    "",
    "These observations come from rendered DOM inspection and accessible CSS rules. No forms were submitted, no purchases were made, and no consequential actions were triggered.",
    "",
  ];
  const pageById = new Map(bundle.pages.map((p) => [p.id, p]));
  const byType = new Map<string, typeof bundle.interactions>();
  for (const interaction of bundle.interactions) {
    const list = byType.get(interaction.type) ?? [];
    list.push(interaction);
    byType.set(interaction.type, list);
  }
  if (!byType.size) {
    lines.push("_No observable interactions were detected._");
    return lines.join("\n");
  }
  for (const [type, list] of [...byType.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`## ${type}`, "");
    lines.push(`Observed on ${new Set(list.map((i) => i.pageId)).size} page(s).`, "");
    for (const interaction of list) {
      const page = interaction.pageId ? pageById.get(interaction.pageId) : null;
      lines.push(`### ${interaction.label ?? type}`, "");
      if (page) lines.push(`- Page: ${page.url}`);
      lines.push(`- Viewport: ${interaction.viewport ?? "desktop"}`);
      if (interaction.selector) lines.push(`- Selector: \`${inline(interaction.selector)}\``);
      if (interaction.description) lines.push("", interaction.description, "");
      if (interaction.evidenceJson) {
        lines.push(fence(JSON.stringify(interaction.evidenceJson, null, 2), "json"), "");
      }
    }
  }
  return lines.join("\n");
}

function buildContentSeoMd(bundle: ProjectBundle): string {
  const lines: string[] = [`# Content & SEO — ${bundle.project.name}`, ""];
  const analyzed = bundle.pages.filter((p) => p.status === "analyzed");
  const issues: string[] = [];
  for (const page of analyzed) {
    const evidence = evidenceFor(bundle, page.id);
    if (!evidence) continue;
    if (!evidence.meta.title) issues.push(`${page.url}: missing <title>`);
    if (!evidence.meta.description) issues.push(`${page.url}: missing meta description`);
    else if (evidence.meta.description.length < 50) issues.push(`${page.url}: short meta description (${evidence.meta.description.length} chars)`);
    if (evidence.meta.h1.length === 0) issues.push(`${page.url}: missing H1`);
    if (evidence.meta.h1.length > 1) issues.push(`${page.url}: multiple H1 elements (${evidence.meta.h1.length})`);
    if (!page.canonicalUrl) issues.push(`${page.url}: no canonical URL`);
    else if (page.canonicalUrl !== page.url) issues.push(`${page.url}: canonical points to ${page.canonicalUrl}`);
  }
  const duplicates = bundle.pages.filter((p) => p.duplicateOf);
  if (duplicates.length) issues.push(...duplicates.map((p) => `${p.url}: duplicate content of another analysed page`));

  if (issues.length) {
    lines.push("## Detected issues", "");
    for (const issue of issues) lines.push(`- ${issue}`);
    lines.push("");
  } else {
    lines.push("No obvious title/description/H1/canonical issues were detected.", "");
  }

  lines.push("## Page metadata", "");
  for (const page of analyzed) {
    const evidence = evidenceFor(bundle, page.id);
    if (!evidence) continue;
    lines.push(`### ${page.title || page.url}`, "");
    lines.push(`- URL: ${page.url}`);
    lines.push(`- Category: ${CATEGORY_LABELS[page.category] ?? page.category}`);
    if (evidence.meta.description) lines.push(`- Meta description (${evidence.meta.description.length} chars): ${evidence.meta.description}`);
    if (page.canonicalUrl) lines.push(`- Canonical: ${page.canonicalUrl}`);
    lines.push(`- Language: ${evidence.meta.lang || "not declared"}`);
    lines.push(`- Word count (rendered text): ${evidence.meta.wordCount}`);
    if (evidence.meta.h1.length) lines.push(`- H1: ${evidence.meta.h1.join(" / ")}`);
    if (evidence.meta.h2.length) lines.push(`- H2: ${evidence.meta.h2.slice(0, 10).join(" / ")}`);
    if (evidence.meta.jsonLdTypes.length) lines.push(`- Structured data types: ${evidence.meta.jsonLdTypes.join(", ")}`);
    if (evidence.meta.ogTitle || evidence.meta.ogDescription) {
      lines.push(`- Open Graph: ${evidence.meta.ogTitle || "(no og:title)"} — ${evidence.meta.ogDescription || "(no og:description)"}`);
    }
    if (evidence.meta.robotsMeta) lines.push(`- Robots meta: ${evidence.meta.robotsMeta}`);
    lines.push("");
  }
  return lines.join("\n");
}

function buildPageMd(bundle: ProjectBundle, page: typeof pagesTable.$inferSelect, slug: string): string {
  const evidence = evidenceFor(bundle, page.id);
  const snapshot = bundle.snapshots.get(page.id);
  const lines: string[] = [
    `# ${page.title || page.path || "Page"}`,
    "",
    `- URL: ${page.url}`,
    `- Path: \`${page.path}\``,
    `- Category: ${CATEGORY_LABELS[page.category] ?? page.category}`,
    `- Crawl depth: ${page.depth}`,
    `- HTTP status: ${page.httpStatus ?? "unknown"}`,
    `- Analysed: ${iso(page.analyzedAt)}`,
  ];
  if (page.canonicalUrl) lines.push(`- Canonical: ${page.canonicalUrl}`);
  if (page.duplicateOf) lines.push("- Note: rendered content is a duplicate of another analysed page.");
  if (snapshot?.desktop?.screenshotPath) {
    lines.push(`- Desktop screenshot: [${snapshot.desktop.screenshotPath}](../${snapshot.desktop.screenshotPath})`);
  }
  if (snapshot?.mobile?.screenshotPath) {
    lines.push(`- Mobile screenshot: [${snapshot.mobile.screenshotPath}](../${snapshot.mobile.screenshotPath})`);
  }
  lines.push("");

  if (evidence) {
    lines.push("## Metadata", "");
    lines.push(`- Title: ${evidence.meta.title || "(none)"}`);
    lines.push(`- Description: ${evidence.meta.description || "(none)"}`);
    lines.push(`- Language: ${evidence.meta.lang || "not declared"}`);
    lines.push(`- Rendered word count: ${evidence.meta.wordCount}`);
    lines.push(`- H1: ${evidence.meta.h1.join(" / ") || "(none)"}`);
    if (evidence.meta.h2.length) lines.push(`- H2: ${evidence.meta.h2.join(" / ")}`);
    lines.push("");

    lines.push("## Structure outline", "");
    if (evidence.outline.length) lines.push(...sectionTree(evidence.outline), "");
    else lines.push("_No landmark sections were detected._", "");

    const colors = evidence.styles.colors.slice(0, 8);
    if (colors.length) {
      lines.push("## Colours on this page", "", "| Colour | Uses | Background | Text | Border |", "| --- | --- | --- | --- | --- |");
      for (const color of colors) {
        lines.push(`| \`${color.value}\` | ${color.count} | ${color.background} | ${color.text} | ${color.border} |`);
      }
      lines.push("");
    }
    const fonts = evidence.styles.fonts.slice(0, 5);
    if (fonts.length) {
      lines.push("## Fonts on this page", "");
      for (const font of fonts) lines.push(`- \`${font.family}\` — ${font.count} text nodes, sizes ${font.sizes.join(", ")}px`);
      lines.push("");
    }

    const pageInteractions = bundle.interactions.filter((i) => i.pageId === page.id);
    if (pageInteractions.length) {
      lines.push("## Interactions", "");
      for (const interaction of pageInteractions) {
        lines.push(`- **${interaction.type}** — ${interaction.description ?? interaction.label ?? ""}`);
      }
      lines.push("");
    }

    const pageAssets = bundle.assets.filter((a) => a.pageId === page.id);
    if (pageAssets.length) {
      lines.push("## Assets referenced", "", "| Type | Status | Local path | Source |", "| --- | --- | --- | --- |");
      for (const asset of pageAssets.slice(0, 60)) {
        lines.push(
          `| ${asset.assetType} | ${asset.downloadStatus} | ${asset.localPath ? `\`${asset.localPath}\`` : "—"} | ${asset.url.slice(0, 120)} |`,
        );
      }
      lines.push("");
    }

    const responsive = page.responsiveJson as ResponsiveDiff | null;
    if (responsive) {
      lines.push("## Responsive behaviour", "");
      lines.push(`- Desktop heading sizes: ${responsive.headingSizeDesktop.min}–${responsive.headingSizeDesktop.max}px`);
      lines.push(`- Mobile heading sizes: ${responsive.headingSizeMobile.min}–${responsive.headingSizeMobile.max}px`);
      lines.push(`- Navigation links: ${responsive.desktopNavLinks} desktop / ${responsive.mobileNavLinks} mobile`);
      if (responsive.navChanged) lines.push("- Navigation changes between viewports.");
      if (responsive.hiddenOnMobile.length) {
        lines.push("- Elements hidden on mobile:");
        for (const hidden of responsive.hiddenOnMobile.slice(0, 12)) {
          lines.push(`  - \`${hidden.tag}\` ${hidden.text ? `“${hidden.text}”` : `(${hidden.path})`}`);
        }
      }
      if (responsive.overflowMobile) lines.push("- Horizontal overflow detected at the mobile viewport.");
      if (responsive.notes.length) lines.push(...responsive.notes.map((n) => `- ${n}`));
      lines.push("");
    }
  } else {
    lines.push("_No rendered evidence was stored for this page._", "");
  }

  lines.push(`<!-- Generated from page slug: ${slug} -->`, "");
  return lines.join("\n");
}

function buildRecreationPrompt(bundle: ProjectBundle): string {
  const analyzed = bundle.pages.filter((p) => p.status === "analyzed");
  const lines: string[] = [
    "# Reconstruction Prompt",
    "",
    `You are rebuilding **${bundle.project.name}** (${bundle.project.url}) from a measured analysis package.`,
    "Use the evidence in this package. Do not invent sections, copy, colours, assets or behaviours that are not described here.",
    "",
    "## Objective",
    "",
    "Produce a production-quality, responsive front-end that recreates the visual identity, page hierarchy, layout system and interaction patterns of the original site. Prefer a modern component-based stack (for example Next.js + React + TypeScript + Tailwind CSS). Keep the implementation accessible (semantic landmarks, keyboard focus states, ARIA for interactive widgets).",
    "",
    "## Constraints",
    "",
    "- Treat every value in this document as evidence from a rendered capture, not as a pixel-perfect specification of untested states.",
    "- Do not submit forms, authenticate, purchase, or trigger external actions in the recreated site.",
    "- Asset licences are unknown unless stated. Replace third-party imagery if you do not have rights; keep layout dimensions.",
    "- Preserve the information architecture and navigation labels captured in `tokens/sitemap.json`.",
    "",
    "## Pages to build",
    "",
  ];
  for (const page of analyzed) {
    lines.push(`- **${page.title || page.path}** — ${page.url} (${CATEGORY_LABELS[page.category] ?? page.category}, depth ${page.depth})`);
  }
  lines.push("");

  const tokens = groupTokens(bundle.tokens);
  lines.push("## Visual identity", "");
  const color = (name: string) => tokenValue(bundle, "color", name);
  const colorLines = [
    ["Background", color("background")],
    ["Surface", color("surface")],
    ["Text", color("text")],
    ["Muted text", color("text-muted")],
    ["Border", color("border")],
    ["Accent", color("accent")],
  ].filter(([, value]) => value);
  if (colorLines.length) {
    for (const [label, value] of colorLines) lines.push(`- ${label}: \`${value}\``);
  } else if ((tokens.color ?? []).length) {
    for (const c of (tokens.color ?? []).slice(0, 8)) lines.push(`- \`${c.value}\` (${c.count} uses)`);
  }
  const bodyFont = tokenValue(bundle, "font", "family-body");
  const headingFont = tokenValue(bundle, "font", "family-heading");
  const bodySize = tokenValue(bundle, "font", "size-body");
  if (bodyFont) lines.push(`- Body font: ${bodyFont}`);
  if (headingFont) lines.push(`- Heading font: ${headingFont}`);
  if (bodySize) lines.push(`- Base font size: ${bodySize}`);
  const spaces = tokens.spacing ?? [];
  if (spaces.length) lines.push(`- Spacing scale: ${spaces.map((s) => s.value).join(", ")}`);
  const radii = tokens.radius ?? [];
  if (radii.length) lines.push(`- Corner radii: ${radii.map((r) => r.value).join(", ")}`);
  const containers = (tokens.layout ?? []).filter((l) => l.name.startsWith("container"));
  if (containers.length) lines.push(`- Container widths: ${containers.map((c) => c.value).join(", ")}`);
  lines.push("");

  const buttons = bundle.tokens.filter((t) => t.category === "button");
  if (buttons.length) {
    lines.push("### Buttons", "");
    for (const button of buttons) {
      const style = (button.evidenceJson as { style?: Record<string, unknown> } | null)?.style;
      if (!style) continue;
      lines.push(
        `- **${button.name}** — background ${String(style.backgroundColor ?? "transparent")}, text ${String(style.color ?? "inherit")}, radius ${String(style.borderRadius ?? "")}, padding ${String(style.padding ?? "")}, font ${String(style.fontSize ?? "")}/${String(style.fontWeight ?? "")}.`,
      );
    }
    lines.push("");
  }

  lines.push("## Layout & responsive system", "");
  const mobileCaptured = bundle.pages.some((p) => bundle.snapshots.get(p.id)?.mobile);
  lines.push(`- Desktop reference viewport: 1440×900.${mobileCaptured ? " Mobile reference viewport: 390×844." : ""}`);
  if (mobileCaptured) {
    const navPages = analyzed.filter((p) => {
      const diff = p.responsiveJson as ResponsiveDiff | null;
      return diff?.navChanged;
    });
    lines.push(
      navPages.length
        ? `- Navigation adapts on ${navPages.length} page(s) (link counts or toggle visibility change). Implement a keyboard-accessible mobile menu.`
        : "- Navigation remains structurally consistent between captured viewports.",
    );
    for (const page of analyzed.slice(0, 8)) {
      const diff = page.responsiveJson as ResponsiveDiff | null;
      if (!diff) continue;
      const parts = [
        `headings ${diff.headingSizeDesktop.max}px → ${diff.headingSizeMobile.max}px`,
        `${diff.hiddenOnMobile.length} element(s) hidden on mobile`,
        diff.overflowMobile ? "mobile horizontal overflow observed" : "",
      ].filter(Boolean);
      if (parts.length) lines.push(`- ${page.path}: ${parts.join("; ")}.`);
    }
  }
  lines.push("");

  lines.push("## Page-by-page blueprint", "");
  for (const page of analyzed) {
    const evidence = evidenceFor(bundle, page.id);
    lines.push(`### ${page.title || page.path}`, "");
    lines.push(`Source: ${page.url}${page.canonicalUrl ? ` (canonical: ${page.canonicalUrl})` : ""}`, "");
    if (!evidence) {
      lines.push("_No structural evidence captured._", "");
      continue;
    }
    if (evidence.meta.description) lines.push(`Purpose/meta: ${evidence.meta.description}`, "");
    lines.push("Section order:");
    for (const node of evidence.outline) {
      lines.push(...sectionBlueprint(node, 0));
    }
    if (evidence.nav.present) {
      lines.push("", `Navigation links (${evidence.nav.links.length}): ${evidence.nav.links.map((l) => l.text || l.href).slice(0, 12).join(" · ")}`);
    }
    if (evidence.forms.length) {
      lines.push("", `Forms: ${evidence.forms.map((f) => `${f.fieldCount} fields (${f.fields.map((x) => x.type).slice(0, 8).join(", ")})`).join("; ")}`);
    }
    lines.push("");
  }

  if (bundle.components.length) {
    lines.push("## Reusable components", "");
    for (const component of bundle.components.filter((c) => c.type !== "section")) {
      lines.push(
        `- **${component.name}** (${component.type}, ${component.occurrences}× across ${component.pageCount} page(s))${component.interpretation ? ` — ${component.interpretation}` : ""}`,
      );
    }
    const sections = bundle.components.filter((c) => c.type === "section" || ["hero", "features", "pricing", "testimonials", "faq", "footer", "header", "cta"].includes(c.type));
    for (const section of sections) {
      lines.push(`- **${section.name}** — ${section.occurrences}× across ${section.pageCount} page(s). Recreate with the measured styles in \`reports/components.md\`.`);
    }
    lines.push("");
  }

  const interactionTypes = [...new Set(bundle.interactions.map((i) => i.type))];
  if (interactionTypes.length) {
    lines.push("## Interactions to implement", "");
    for (const type of interactionTypes) lines.push(`- ${type}`);
    lines.push("", "See `reports/interactions.md` for selectors, evidence and confidence. Treat inferred behaviours as items to verify against the original.", "");
  }

  if (bundle.assets.length) {
    const downloaded = bundle.assets.filter((a) => a.downloadStatus === "downloaded");
    lines.push("## Asset references", "");
    lines.push(`${downloaded.length} asset file(s) were downloaded into \`assets/\`. The full inventory, including failed or reference-only assets, is in \`tokens/assets.json\`. Reuse downloaded files only if you have the rights; otherwise substitute equivalent assets while preserving dimensions.`, "");
  }

  const ai = bundle.ai;
  if (ai) {
    lines.push("## AI interpretation (non-authoritative)", "");
    lines.push(ai.summary);
    if (ai.visualHierarchy) lines.push("", `Visual hierarchy: ${ai.visualHierarchy}`);
    if (ai.designPatterns.length) lines.push("", "Design patterns:", ...ai.designPatterns.map((p) => `- ${p}`));
    if (ai.recreationInstructions.length) {
      lines.push("", "Suggested build sequence:", ...ai.recreationInstructions.map((p, i) => `${i + 1}. ${p}`));
    }
    lines.push("");
  }

  lines.push("## Deliverables", "");
  lines.push("- Implement all pages listed above with a shared layout, header, footer and design tokens.", "- Include responsive breakpoints that reproduce the captured desktop and mobile layouts.", "- Include the documented interactive components with accessible fallbacks.", "- Keep content faithful to the captured headings and sections; do not fabricate pricing, claims or contact details.", "");
  return lines.join("\n");
}

function sectionBlueprint(node: SectionNode, depth: number): string[] {
  const indent = "  ".repeat(depth);
  const heading = node.heading ? `**${node.heading}**` : "(untitled section)";
  const lines = [
    `${indent}- ${heading} — \`${node.tag}\`${node.role !== node.tag ? ` role=${node.role}` : ""}, ${node.counts.images} media, ${node.counts.buttons} buttons, ${node.counts.forms} forms`,
  ];
  if (node.textSample && !node.heading) lines.push(`${indent}  - Text sample: ${node.textSample.slice(0, 160)}`);
  for (const child of node.childSections.slice(0, 12)) {
    if (depth < 3) lines.push(...sectionBlueprint(child, depth + 1));
  }
  return lines;
}

function buildAnalysisReport(bundle: ProjectBundle): string {
  const analyzed = bundle.pages.filter((p) => p.status === "analyzed");
  const failed = bundle.pages.filter((p) => p.status === "failed");
  const duplicates = bundle.pages.filter((p) => p.duplicateOf);
  const job = bundle.job;
  const options = job?.optionsJson as Record<string, unknown> | null;
  const lines: string[] = [
    `# Analysis Report — ${bundle.project.name}`,
    "",
    `- Source: ${bundle.project.url}`,
    `- Generated: ${new Date().toISOString()}`,
    `- Status: ${bundle.project.status}`,
    `- Pages discovered: ${bundle.pages.length}`,
    `- Pages analysed: ${analyzed.length}`,
    `- Pages failed: ${failed.length}`,
    `- Duplicate pages: ${duplicates.length}`,
    "",
    "## Crawl configuration",
    "",
  ];
  if (options) {
    for (const [key, value] of Object.entries(options)) {
      if (typeof value === "object") lines.push(`- ${key}: \`${JSON.stringify(value)}\``);
      else lines.push(`- ${key}: \`${String(value)}\``);
    }
  } else {
    lines.push("_No job configuration recorded._");
  }
  lines.push("");

  lines.push("## Page inventory", "", "| Page | Depth | Category | Status | HTTP | Title |", "| --- | --- | --- | --- | --- | --- |");
  for (const page of bundle.pages) {
    lines.push(
      `| ${page.path || "/"} | ${page.depth} | ${CATEGORY_LABELS[page.category] ?? page.category} | ${page.status} | ${page.httpStatus ?? "—"} | ${inline(page.title ?? "")} |`,
    );
  }
  lines.push("");

  if (failed.length) {
    lines.push("## Failures", "", "| Page | Error |", "| --- | --- |");
    for (const page of failed) lines.push(`| ${page.url} | ${inline(page.error ?? "unknown")} |`);
    lines.push("");
  }

  if (duplicates.length) {
    lines.push("## Duplicate content", "");
    for (const page of duplicates) lines.push(`- ${page.url} duplicates another analysed page (content hash match).`);
    lines.push("");
  }

  const origin = new URL(bundle.project.url).origin;
  const internalLinks = new Set<string>();
  const externalLinks = new Set<string>();
  for (const page of analyzed) {
    const evidence = evidenceFor(bundle, page.id);
    for (const link of evidence?.links ?? []) {
      try {
        if (new URL(link.href).origin === origin) internalLinks.add(link.href);
        else externalLinks.add(link.href);
      } catch {
        // ignore
      }
    }
  }
  lines.push("## Link graph summary", "");
  lines.push(`- Unique internal link targets observed: ${internalLinks.size}`);
  lines.push(`- Unique external link targets observed: ${externalLinks.size} (not browsed)`);
  lines.push("");

  lines.push("## AI interpretation", "");
  if (bundle.ai) {
    lines.push(`Model: ${bundle.project.aiModel ?? "unknown"}`, "");
    lines.push(bundle.ai.summary, "");
    if (bundle.ai.visualHierarchy) lines.push(`**Visual hierarchy:** ${bundle.ai.visualHierarchy}`, "");
    if (bundle.ai.designPatterns.length) {
      lines.push("**Design patterns:**", ...bundle.ai.designPatterns.map((p) => `- ${p}`), "");
    }
  } else {
    lines.push(
      bundle.project.aiStatus === "unavailable"
        ? "AI interpretation was unavailable (Ollama not running or no local model installed). Results are deterministic extracted evidence only."
        : bundle.project.aiStatus === "failed"
          ? "AI interpretation failed validation or the model returned an invalid response. Deterministic evidence is unaffected."
          : "AI interpretation was not requested or has not run. All results in this package are deterministic evidence.",
      "",
    );
  }

  lines.push("## Limitations", "");
  lines.push(
    "- Computed styles reflect a single rendered state per viewport at analysis time; hover, focus, logged-in and personalised states were not exhaustively exercised.",
    "- Anti-bot challenges, consent walls or client-side gating may prevent full rendering. Failed pages are listed above.",
    "- Images and fonts may be protected by copyright. Licence notes in `tokens/assets.json` indicate only what the page declared.",
    "- Scroll-triggered and carousel behaviours are inferred from DOM/CSS signals unless explicitly marked observed.",
    "",
  );
  return lines.join("\n");
}

function buildReadme(bundle: ProjectBundle, generatedFiles: string[]): string {
  const analyzed = bundle.pages.filter((p) => p.status === "analyzed");
  const buttons = bundle.tokens.filter((t) => t.category === "button");
  const screenshotCount = bundle.pages.filter((p) => bundle.snapshots.get(p.id)?.desktop?.screenshotPath).length;
  const lines: string[] = [
    `# ${bundle.project.name} — Reconstruction Package`,
    "",
    `Generated by **Sitecraft Intel** on ${new Date().toISOString()}.`,
    "",
    `Source website: ${bundle.project.url}`,
    "",
    `This package contains measured evidence from **${analyzed.length} analysed page(s)**, ${screenshotCount} desktop screenshots${bundle.pages.some((p) => bundle.snapshots.get(p.id)?.mobile) ? ", mobile screenshots" : ""}, ${bundle.assets.filter((a) => a.downloadStatus === "downloaded").length} downloaded assets, ${bundle.tokens.length} design tokens and ${bundle.components.length} component observations.`,
    "",
    "## Contents",
    "",
  ];
  const descriptions: Record<string, string> = {
    "reports/site-summary.md": "Crawl configuration, page inventory, failures, links and limitations.",
    "reports/design-tokens.md": "Colour, typography, spacing, radius, shadow, layout and button tokens.",
    "reports/components.md": "Repeated sections and UI patterns, with markup samples and styles.",
    "reports/interactions.md": "Observed dropdowns, menus, tabs, carousels, sticky navigation and animation signals.",
    "reports/content-and-seo.md": "Titles, descriptions, headings, canonicals and detected SEO issues.",
    "reports/recreation-prompt.md": "A detailed build brief for an AI coding assistant.",
    "tokens/tokens.json": "Machine-readable token export with measured/inferred provenance.",
    "tokens/sitemap.json": "Discovered pages, categories, depths, statuses and responsive notes.",
    "tokens/assets.json": "Every referenced asset, local copy, status and licence note.",
  };
  for (const file of generatedFiles) {
    if (descriptions[file]) lines.push(`- **${file}** — ${descriptions[file]}`);
  }
  if (generatedFiles.includes("pages")) {
    lines.push("- **pages/** — Per-page structure, metadata, screenshots, assets and responsive notes.");
  }
  if (bundle.assets.some((a) => a.downloadStatus === "downloaded")) {
    lines.push("- **assets/** — Downloaded images, logos, icons and fonts.");
  }
  if (screenshotCount > 0) {
    lines.push("- **screenshots/desktop/** and **screenshots/mobile/** — Rendered viewport captures.");
  }
  lines.push("");

  if (buttons.length) {
    lines.push("## Visual snapshot", "");
    const background = tokenValue(bundle, "color", "background");
    const accent = tokenValue(bundle, "color", "accent");
    const bodyFont = tokenValue(bundle, "font", "family-body");
    if (background) lines.push(`- Primary background: \`${background}\``);
    if (accent) lines.push(`- Accent: \`${accent}\``);
    if (bodyFont) lines.push(`- Body typeface: ${bodyFont}`);
    lines.push("");
  }

  lines.push(
    "## How to use this package",
    "",
    "1. Read `reports/recreation-prompt.md` first — it is written to be pasted into an AI coding assistant.",
    "2. Use `tokens/tokens.json` to seed your design system, then compare with `reports/design-tokens.md` for context.",
    "3. Build the pages in the order shown in `tokens/sitemap.json`, reusing the patterns in `reports/components.md`.",
    "4. Implement interactions from `reports/interactions.md`; verify inferred behaviour against the original.",
    "5. Substitute copyrighted assets unless you have confirmed reuse rights.",
    "",
    "## Provenance",
    "",
    "All values were extracted deterministically from rendered pages using Chromium/Playwright. AI interpretation, when present, is stored separately (see `reports/site-summary.md`) and never overrides measurements.",
    "",
  );
  return lines.join("\n");
}

export async function generateDocumentation(projectId: string): Promise<GeneratedPackage> {
  await ensureProjectDirs(projectId);
  const bundle = loadProjectBundle(projectId);
  const pkg = packageDir(projectId);
  const analyzed = bundle.pages.filter((p) => p.status === "analyzed");

  const files: Record<string, string> = {};
  const generatedFiles: string[] = ["README.md", "reports/site-summary.md"];
  files["README.md"] = "";
  files["reports/site-summary.md"] = buildAnalysisReport(bundle);

  if (bundle.tokens.length > 0) {
    files["reports/design-tokens.md"] = buildDesignSystemMd(bundle);
    files["tokens/tokens.json"] = buildDesignTokensJson(bundle);
    generatedFiles.push("reports/design-tokens.md", "tokens/tokens.json");
  }
  if (bundle.components.length > 0) {
    files["reports/components.md"] = buildComponentsMd(bundle);
    generatedFiles.push("reports/components.md");
  }
  if (bundle.interactions.length > 0) {
    files["reports/interactions.md"] = buildInteractionsMd(bundle);
    generatedFiles.push("reports/interactions.md");
  }
  if (analyzed.length > 0) {
    files["reports/content-and-seo.md"] = buildContentSeoMd(bundle);
    files["reports/recreation-prompt.md"] = buildRecreationPrompt(bundle);
    files["tokens/sitemap.json"] = buildSitemapJson(bundle);
    generatedFiles.push(
      "reports/content-and-seo.md",
      "reports/recreation-prompt.md",
      "tokens/sitemap.json",
    );
    generatedFiles.push("pages");
  }
  if (bundle.assets.length > 0) {
    files["tokens/assets.json"] = buildAssetManifest(bundle);
    generatedFiles.push("tokens/assets.json");
  }

  files["README.md"] = buildReadme(bundle, generatedFiles);

  // Remove stale generated markdown/json from a previous run without touching assets.
  const existing = await fs.readdir(pkg).catch(() => [] as string[]);
  for (const entry of existing) {
    if (/\.(md|json)$/i.test(entry)) {
      await fs.rm(path.join(pkg, entry), { force: true }).catch(() => undefined);
    }
  }
  for (const folder of ["reports", "tokens"]) {
    const dir = path.join(pkg, folder);
    const entries = await fs.readdir(dir).catch(() => [] as string[]);
    for (const entry of entries) {
      if (/\.(md|json)$/i.test(entry)) {
        await fs.rm(path.join(dir, entry), { force: true }).catch(() => undefined);
      }
    }
  }
  const pagesDir = path.join(pkg, "pages");
  const existingPages = await fs.readdir(pagesDir).catch(() => [] as string[]);
  for (const file of existingPages) {
    if (file.endsWith(".md")) await fs.rm(path.join(pagesDir, file), { force: true }).catch(() => undefined);
  }

  const usedSlugs = new Set<string>();
  for (const page of analyzed) {
    let slug = pageSlug(page.path, new URL(page.url).search);
    if (usedSlugs.has(slug)) slug = `${slug}-${page.id.slice(0, 6)}`;
    usedSlugs.add(slug);
    files[path.join("pages", `${slug}.md`)] = buildPageMd(bundle, page, slug);
  }

  for (const [relative, content] of Object.entries(files)) {
    const abs = safeResolve(pkg, relative);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, content, "utf8");
  }
  generatedFiles.sort();
  return { files: generatedFiles, packagePath: pkg };
}

export async function listPackageFiles(projectId: string): Promise<{ path: string; size: number; modified: string }[]> {
  const pkg = packageDir(projectId);
  const results: { path: string; size: number; modified: string }[] = [];
  const walk = async (dir: string, prefix = "") => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        await walk(abs, rel);
      } else {
        const stat = await fs.stat(abs);
        results.push({ path: rel, size: stat.size, modified: stat.mtime.toISOString() });
      }
    }
  };
  await walk(pkg);
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

export async function readPackageDocument(projectId: string, relative: string): Promise<string> {
  if (!/\.(md|json)$/i.test(relative)) throw new Error("Only Markdown and JSON documents can be previewed");
  const abs = safeResolve(packageDir(projectId), relative);
  return fs.readFile(abs, "utf8");
}

export function packageHash(content: string): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

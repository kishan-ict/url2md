import type { PageEvidence } from "@/types/evidence";

/**
 * This function is serialized and executed inside the page by Playwright.
 * It must be self-contained: no imports or outer-scope references survive
 * serialization. Only deterministic, observable evidence is collected.
 *
 * `addInitScript` from the caller installs `document.__sitecraftExtract`
 * with the same logic so that this file's canary export can also be injected
 * by unit tests. Keep the implementation in this single function.
 */
export function extractPageEvidence(viewportName: "desktop" | "mobile"): PageEvidence {
  const MAX_ELEMENTS = 9000;
  const start = performance.now();

  const abs = (value: string | null | undefined, base?: string): string => {
    if (!value) return "";
    try {
      return new URL(value, base ?? document.baseURI).toString();
    } catch {
      return "";
    }
  };

  const rgbaToHex = (input: string): string => {
    if (!input) return "";
    const value = input.trim().toLowerCase();
    if (value === "transparent" || value === "rgba(0, 0, 0, 0)" || value === "rgba(0,0,0,0)") {
      return "";
    }
    const match = value.match(/^rgba?\(([^)]+)\)$/);
    if (!match) {
      if (value.startsWith("#")) return value;
      if (value === "currentcolor") return "";
      return value.slice(0, 80);
    }
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    const [r, g, b] = parts;
    if (![r, g, b].every((n) => Number.isFinite(n))) return "";
    const alpha = parts.length > 3 ? parts[3] : 1;
    if (alpha === 0) return "";
    const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    const base = `#${hex(r)}${hex(g)}${hex(b)}`;
    return alpha < 1 ? `${base}${hex(alpha * 255)}` : base;
  };

  const norm = (value: string): string => value.replace(/\s+/g, " ").trim();
  const short = (value: string, max = 160): string =>
    norm(value).slice(0, max);

  const bump = (map: Map<string, number>, key: string, by = 1) => {
    if (!key) return;
    const cleaned = short(key, 180);
    map.set(cleaned, (map.get(cleaned) ?? 0) + by);
  };

  const topValues = (map: Map<string, number>, limit = 40) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([value, count]) => ({ value, count }));

  const colorMap = new Map<
    string,
    { count: number; background: number; text: number; border: number }
  >();
  const addColor = (value: string, role: "background" | "text" | "border") => {
    const hex = rgbaToHex(value);
    if (!hex) return;
    const entry = colorMap.get(hex) ?? { count: 0, background: 0, text: 0, border: 0 };
    entry.count += 1;
    entry[role] += 1;
    colorMap.set(hex, entry);
  };

  const fontMap = new Map<string, { count: number; weights: Set<number>; sizes: Set<number> }>();
  const addFont = (family: string, weight: number, size: number) => {
    const key = short(family, 120);
    if (!key) return;
    const entry = fontMap.get(key) ?? { count: 0, weights: new Set<number>(), sizes: new Set<number>() };
    entry.count += 1;
    if (Number.isFinite(weight)) entry.weights.add(weight);
    if (Number.isFinite(size)) entry.sizes.add(size);
    fontMap.set(key, entry);
  };

  const fontSizes = new Map<string, number>();
  const fontWeights = new Map<string, number>();
  const lineHeights = new Map<string, number>();
  const letterSpacings = new Map<string, number>();
  const paddings = new Map<string, number>();
  const margins = new Map<string, number>();
  const gaps = new Map<string, number>();
  const radii = new Map<string, number>();
  const borders = new Map<string, number>();
  const shadows = new Map<string, number>();
  const containers = new Map<string, number>();
  const gradients = new Map<string, number>();
  let sampledCount = 0;

  const visible = (el: Element, cs: CSSStyleDeclaration, rect: DOMRect): boolean =>
    cs.display !== "none" &&
    cs.visibility !== "hidden" &&
    Number(cs.opacity || "1") > 0 &&
    rect.width > 1 &&
    rect.height > 1;

  const allElements = Array.from(document.querySelectorAll("body *")).slice(0, MAX_ELEMENTS);
  const sectionCandidates = new Set<Element>();
  const sectionTags = new Set([
    "header",
    "nav",
    "main",
    "footer",
    "aside",
    "section",
    "article",
    "form",
  ]);
  const sectionHints =
    /(^|[\s_-])(hero|header|nav|navbar|footer|section|feature|features|card|testimonial|pricing|faq|cta|banner|content|gallery|team|contact)([\s_-]|$)/i;

  const buttonMap = new Map<string, { count: number; data: Record<string, string> }>();
  const cardMap = new Map<string, { count: number; data: Record<string, string> }>();

  for (const el of allElements) {
    const tag = el.tagName.toLowerCase();
    if (sectionTags.has(tag) || el.getAttribute("role") || sectionHints.test(el.className?.toString?.() ?? "")) {
      sectionCandidates.add(el);
    }
    const rect = el.getBoundingClientRect();
    if (rect.width * rect.height < 4) continue;
    let cs: CSSStyleDeclaration;
    try {
      cs = getComputedStyle(el);
    } catch {
      continue;
    }
    const isVisible = visible(el, cs, rect);
    if (!isVisible) continue;
    sampledCount++;

    const bg = cs.backgroundColor;
    const bgImage = cs.backgroundImage;
    const textColor = cs.color;
    const hasText = (el.textContent ?? "").trim().length > 0;
    addColor(bg, "background");
    if (hasText) addColor(textColor, "text");
    for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
      const width = parseFloat(cs[`border${side}Width` as "borderTopWidth"]);
      if (width > 0 && cs[`border${side}Style` as "borderTopStyle"] !== "none") {
        addColor(cs[`border${side}Color` as "borderTopColor"], "border");
      }
    }

    const family = cs.fontFamily;
    const size = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10);
    if (hasText && size > 0) {
      addFont(family, Number.isFinite(weight) ? weight : 400, size);
      bump(fontSizes, cs.fontSize);
      bump(fontWeights, cs.fontWeight);
      bump(lineHeights, cs.lineHeight);
      bump(letterSpacings, cs.letterSpacing);
    }

    bump(paddings, cs.paddingTop);
    bump(paddings, cs.paddingRight);
    bump(paddings, cs.paddingBottom);
    bump(paddings, cs.paddingLeft);
    if (cs.marginTop !== "auto") bump(margins, cs.marginTop);
    if (cs.marginRight !== "auto") bump(margins, cs.marginRight);
    if (cs.marginBottom !== "auto") bump(margins, cs.marginBottom);
    if (cs.marginLeft !== "auto") bump(margins, cs.marginLeft);
    bump(gaps, cs.gap);
    for (const corner of ["TopLeft", "TopRight", "BottomRight", "BottomLeft"] as const) {
      bump(radii, cs[`border${corner}Radius` as "borderTopLeftRadius"]);
    }
    if (cs.boxShadow && cs.boxShadow !== "none") bump(shadows, cs.boxShadow);
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none") {
      bump(borders, `${cs.borderTopWidth} ${cs.borderTopStyle} ${rgbaToHex(cs.borderTopColor)}`);
    }
    if (cs.maxWidth && cs.maxWidth.endsWith("px") && parseFloat(cs.maxWidth) >= 400) {
      bump(containers, cs.maxWidth);
    }
    if (bgImage && bgImage !== "none") {
      if (bgImage.includes("gradient")) bump(gradients, short(bgImage, 180));
    }

    const isButton =
      tag === "button" ||
      el.getAttribute("role") === "button" ||
      (tag === "a" && /(^|[\s_-])(btn|button|cta)([\s_-]|$)/i.test(el.className?.toString?.() ?? ""));
    if (isButton && rect.width < 700 && rect.height < 200) {
      const signature = [
        bg,
        textColor,
        cs.borderRadius,
        cs.paddingTop + " " + cs.paddingRight,
        cs.fontSize,
        cs.fontWeight,
      ].join("|");
      const existing = buttonMap.get(signature);
      if (existing) existing.count++;
      else if (buttonMap.size < 30) {
        buttonMap.set(signature, {
          count: 1,
          data: {
            tag,
            textSample: short((el.textContent ?? "").trim(), 60),
            backgroundColor: rgbaToHex(bg),
            color: rgbaToHex(textColor),
            borderRadius: cs.borderRadius,
            padding: `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`,
            border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${rgbaToHex(cs.borderTopColor)}`,
            fontFamily: family,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            boxShadow: cs.boxShadow,
            transition: cs.transition,
            signature,
          },
        });
      }
    }

    const isCardCandidate =
      tag !== "button" &&
      tag !== "a" &&
      rect.width > 180 &&
      rect.height > 100 &&
      (cs.boxShadow !== "none" || (parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderTopLeftRadius) > 0 || cs.backgroundColor !== "rgba(0, 0, 0, 0)"));
    if (isCardCandidate) {
      const signature = [bg, cs.borderTopLeftRadius, cs.boxShadow, cs.borderTopWidth].join("|");
      const existing = cardMap.get(signature);
      if (existing) existing.count++;
      else if (cardMap.size < 30) {
        cardMap.set(signature, {
          count: 1,
          data: {
            tag,
            backgroundColor: rgbaToHex(bg),
            border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${rgbaToHex(cs.borderTopColor)}`,
            borderRadius: cs.borderTopLeftRadius,
            boxShadow: cs.boxShadow,
            padding: `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`,
            signature,
          },
        });
      }
    }
  }

  // CSS custom properties and :hover declarations from accessible stylesheets.
  const cssVariables = new Map<string, number>();
  const hoverStyles: { selector: string; declarations: string }[] = [];
  const sheetCount = document.styleSheets.length;
  for (let s = 0; s < sheetCount && s < 40; s++) {
    const sheet = document.styleSheets[s];
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    const walk = (list: CSSRuleList, depth: number) => {
      if (depth > 3) return;
      for (let i = 0; i < list.length; i++) {
        const rule = list[i] as CSSRule & {
          selectorText?: string;
          style?: CSSStyleDeclaration;
          cssRules?: CSSRuleList;
        };
        if (rule.selectorText && rule.style) {
          const selector = rule.selectorText;
          if (selector.includes(":root") || selector.includes("html")) {
            for (let p = 0; p < rule.style.length && p < 200; p++) {
              const prop = rule.style[p];
              if (prop.startsWith("--")) {
                const val = rule.style.getPropertyValue(prop).trim();
                if (val) bump(cssVariables, `${prop}: ${short(val, 120)}`);
              }
            }
          }
          if (selector.includes(":hover") && hoverStyles.length < 12) {
            const decls: string[] = [];
            for (const prop of [
              "color",
              "background-color",
              "border-color",
              "transform",
              "box-shadow",
              "opacity",
            ]) {
              const val = rule.style.getPropertyValue(prop);
              if (val) decls.push(`${prop}: ${short(val, 80)}`);
            }
            if (decls.length) {
              hoverStyles.push({
                selector: short(selector, 140),
                declarations: decls.join("; "),
              });
            }
          }
        }
        if (rule.cssRules) walk(rule.cssRules, depth + 1);
      }
    };
    walk(rules, 0);
  }

  // ---- Section outline ----
  const isSectionElement = (el: Element): boolean => {
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute("role") ?? "";
    if (sectionTags.has(tag)) return true;
    if (["banner", "navigation", "contentinfo", "main", "region", "complementary"].includes(role)) {
      return true;
    }
    if (tag === "div" || tag === "aside") {
      if (sectionHints.test(el.className?.toString?.() ?? "")) return true;
      const heading = el.querySelector(":scope > h1, :scope > h2, :scope > h3");
      if (heading) return true;
    }
    return false;
  };

  const selected: Element[] = [];
  for (const el of allElements) {
    if (!sectionCandidates.has(el)) continue;
    if (!isSectionElement(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 80 || r.height < 20) continue;
    selected.push(el);
    if (selected.length >= 140) break;
  }

  const sectionHeading = (el: Element): { text: string; level: number } => {
    const own = el.querySelector("h1, h2, h3, h4, h5, h6");
    if (own) {
      return {
        text: short((own.textContent ?? "").trim(), 120),
        level: parseInt(own.tagName.slice(1), 10) || 2,
      };
    }
    const aria = el.getAttribute("aria-label");
    return { text: aria ? short(aria, 120) : "", level: 0 };
  };

  const nearestCandidateAncestor = (el: Element): Element | null => {
    const set = new Set(selected);
    let parent = el.parentElement;
    while (parent && parent !== document.body) {
      if (set.has(parent)) return parent;
      parent = parent.parentElement;
    }
    return null;
  };

  const buildSection = (el: Element, depth: number): import("@/types/evidence").SectionNode => {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const heading = sectionHeading(el);
    const classes = short((el.className?.toString?.() ?? "").replace(/\s+/g, "."), 100);
    const id = el.id ? short(el.id, 60) : "";
    const linkCount = el.querySelectorAll("a").length;
    const imageCount = el.querySelectorAll("img, svg, picture").length;
    const buttonCount = el.querySelectorAll("button, a[role=button], input[type=submit]").length;
    const formCount = el.querySelectorAll("form").length;
    const headingCount = el.querySelectorAll("h1,h2,h3,h4,h5,h6").length;
    const childSections = selected
      .filter((child) => child !== el && el.contains(child) && nearestCandidateAncestor(child) === el)
      .slice(0, 30)
      .map((child) => buildSection(child, depth + 1));
    const html = el.outerHTML
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<svg[\s\S]*?<\/svg>/gi, "<svg>[…]</svg>");
    const tag = el.tagName.toLowerCase();
    const signature = `${tag}|${heading.level ? `h${heading.level}` : ""}|${classes.replace(/\d+/g, "").slice(0, 60)}`;
    return {
      tag,
      role: el.getAttribute("role") ?? tag,
      depth,
      heading: heading.text,
      headingLevel: heading.level,
      classes,
      id,
      textSample: short((el.textContent ?? "").trim(), 220),
      rect: {
        x: Math.round(rect.x),
        y: Math.round(rect.y + window.scrollY),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
      childSections,
      counts: {
        links: linkCount,
        images: imageCount,
        buttons: buttonCount,
        forms: formCount,
        headings: headingCount,
      },
      backgroundColor: rgbaToHex(cs.backgroundColor),
      backgroundImage: cs.backgroundImage.includes("url(") ? short(cs.backgroundImage, 200) : "",
      signature,
      htmlSample: short(html, 1200),
    };
  };

  const roots = selected.filter((el) => !nearestCandidateAncestor(el));
  const outline = roots.slice(0, 24).map((el) => buildSection(el, 0));

  const sectionNameFor = (el: Element): string => {
    let parent: Element | null = el;
    while (parent && parent !== document.body) {
      if (selected.includes(parent)) {
        return sectionHeading(parent).text || parent.tagName.toLowerCase();
      }
      parent = parent.parentElement;
    }
    return "";
  };

  // ---- Assets ----
  const assets: import("@/types/evidence").AssetEvidence[] = [];
  const assetKeys = new Set<string>();
  const addAsset = (asset: import("@/types/evidence").AssetEvidence) => {
    const key = `${asset.kind}|${asset.url}`;
    if (assetKeys.has(key)) return;
    assetKeys.add(key);
    assets.push(asset);
  };

  const imageEls = Array.from(document.querySelectorAll("img")).slice(0, 500);
  for (const img of imageEls) {
    const src = abs(img.currentSrc || img.getAttribute("src"));
    if (!src) continue;
    const rect = img.getBoundingClientRect();
    const alt = short(img.getAttribute("alt") ?? "", 160);
    const inHeader = !!img.closest("header, nav");
    const tiny = rect.width > 0 && rect.width <= 64;
    const kind = inHeader || /logo/i.test(`${alt} ${img.className} ${src}`) ? "logo" : tiny ? "icon" : "image";
    addAsset({
      url: src,
      kind,
      alt,
      width: img.naturalWidth || 0,
      height: img.naturalHeight || 0,
      displayedWidth: Math.round(rect.width),
      displayedHeight: Math.round(rect.height),
      loading: img.getAttribute("loading") ?? "",
      section: sectionNameFor(img),
      inline: src.startsWith("data:"),
      sample: "",
      poster: "",
    });
  }

  for (const el of allElements) {
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || !bg.includes("url(")) continue;
    const matches = bg.match(/url\((['"]?)(.*?)\1\)/g) ?? [];
    for (const match of matches.slice(0, 5)) {
      const inner = match.replace(/^url\((['"]?)/, "").replace(/['"]?\)$/, "");
      const url = abs(inner);
      if (!url) continue;
      addAsset({
        url,
        kind: "background",
        alt: "",
        width: 0,
        height: 0,
        displayedWidth: Math.round(el.getBoundingClientRect().width),
        displayedHeight: Math.round(el.getBoundingClientRect().height),
        loading: "",
        section: sectionNameFor(el),
        inline: url.startsWith("data:"),
        sample: "",
        poster: "",
      });
    }
  }

  const svgs = Array.from(document.querySelectorAll("svg")).slice(0, 60);
  svgs.forEach((svg, index) => {
    if (index >= 5) return;
    const html = svg.outerHTML;
    addAsset({
      url: `inline-svg:${index + 1}`,
      kind: "svg",
      alt: short(svg.getAttribute("aria-label") ?? "", 120),
      width: Math.round(svg.getBoundingClientRect().width),
      height: Math.round(svg.getBoundingClientRect().height),
      displayedWidth: Math.round(svg.getBoundingClientRect().width),
      displayedHeight: Math.round(svg.getBoundingClientRect().height),
      loading: "",
      section: sectionNameFor(svg),
      inline: true,
      sample: short(html, 2400),
      poster: "",
    });
  });

  for (const video of Array.from(document.querySelectorAll("video")).slice(0, 12)) {
    const src = abs(video.currentSrc || video.getAttribute("src"));
    if (src) {
      addAsset({
        url: src,
        kind: "video",
        alt: "",
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        displayedWidth: Math.round(video.getBoundingClientRect().width),
        displayedHeight: Math.round(video.getBoundingClientRect().height),
        loading: "",
        section: sectionNameFor(video),
        inline: false,
        sample: "",
        poster: abs(video.getAttribute("poster")),
      });
    }
    for (const source of Array.from(video.querySelectorAll("source"))) {
      const sourceUrl = abs(source.getAttribute("src"));
      if (!sourceUrl) continue;
      addAsset({
        url: sourceUrl,
        kind: "video",
        alt: "",
        width: 0,
        height: 0,
        displayedWidth: 0,
        displayedHeight: 0,
        loading: "",
        section: sectionNameFor(video),
        inline: false,
        sample: "",
        poster: "",
      });
    }
  }

  const iconLinks = Array.from(
    document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="mask-icon"]'),
  ).slice(0, 8);
  for (const link of iconLinks) {
    const href = abs(link.getAttribute("href"));
    if (!href) continue;
    addAsset({
      url: href,
      kind: "favicon",
      alt: "",
      width: 0,
      height: 0,
      displayedWidth: 0,
      displayedHeight: 0,
      loading: "",
      section: "document head",
      inline: href.startsWith("data:"),
      sample: "",
      poster: "",
    });
  }

  const fontUrls = new Set<string>();
  for (const entry of performance.getEntriesByType("resource")) {
    const name = (entry as PerformanceResourceTiming).name;
    if (/\.(woff2?|ttf|otf|eot)(\?|$)/i.test(name)) fontUrls.add(name);
  }
  for (let s = 0; s < sheetCount && s < 40; s++) {
    const sheet = document.styleSheets[s];
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    if (!rules) continue;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i] as CSSRule & { style?: CSSStyleDeclaration };
      if (rule.constructor.name !== "CSSFontFaceRule" || !rule.style) continue;
      const src = rule.style.getPropertyValue("src");
      for (const match of src.match(/url\((['"]?)(.*?)\1\)/g) ?? []) {
        const inner = match.replace(/^url\((['"]?)/, "").replace(/['"]?\)$/, "");
        const url = abs(inner, sheet.href ?? undefined);
        if (url) fontUrls.add(url);
      }
    }
  }
  for (const url of [...fontUrls].slice(0, 30)) {
    addAsset({
      url,
      kind: "font",
      alt: "",
      width: 0,
      height: 0,
      displayedWidth: 0,
      displayedHeight: 0,
      loading: "",
      section: "stylesheet",
      inline: url.startsWith("data:"),
      sample: "",
      poster: "",
    });
  }

  const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute("content");
  if (ogImage) {
    addAsset({
      url: abs(ogImage),
      kind: "og",
      alt: document.querySelector('meta[property="og:image:alt"]')?.getAttribute("content") ?? "",
      width: 0,
      height: 0,
      displayedWidth: 0,
      displayedHeight: 0,
      loading: "",
      section: "social metadata",
      inline: false,
      sample: "",
      poster: "",
    });
  }

  // ---- Links ----
  const links: import("@/types/evidence").LinkEvidence[] = [];
  const seenLinks = new Set<string>();
  for (const a of Array.from(document.querySelectorAll("a[href]")).slice(0, 2000)) {
    const href = abs(a.getAttribute("href"));
    if (!href || !/^https?:/i.test(href)) continue;
    const key = `${href}|${short((a.textContent ?? "").trim(), 40)}`;
    if (seenLinks.has(key)) continue;
    seenLinks.add(key);
    links.push({
      href,
      text: short((a.textContent ?? "").trim(), 120),
      rel: a.getAttribute("rel") ?? "",
      target: a.getAttribute("target") ?? "",
      isNavigation: !!a.closest("header, nav, footer"),
      ariaLabel: a.getAttribute("aria-label") ?? "",
    });
  }

  // ---- Forms ----
  const forms: import("@/types/evidence").FormEvidence[] = [];
  for (const form of Array.from(document.querySelectorAll("form")).slice(0, 20)) {
    const fields = Array.from(form.querySelectorAll("input, textarea, select")).slice(0, 40).map((field) => ({
      type: field.getAttribute("type") ?? field.tagName.toLowerCase(),
      name: field.getAttribute("name") ?? "",
      placeholder: field.getAttribute("placeholder") ?? "",
      required: field.hasAttribute("required") || field.getAttribute("aria-required") === "true",
    }));
    forms.push({
      action: form.getAttribute("action") ?? "",
      method: (form.getAttribute("method") ?? "get").toLowerCase(),
      selector: form.id ? `#${form.id}` : "form",
      fields,
      fieldCount: fields.length,
    });
  }

  // ---- Navigation ----
  const navEl = document.querySelector("header nav, nav, header") as HTMLElement | null;
  const navCs = navEl ? getComputedStyle(navEl) : null;
  const navLinks = navEl ? Array.from(navEl.querySelectorAll("a")).slice(0, 30) : [];
  const toggle = document.querySelector(
    'button[aria-expanded], [aria-controls][class*="menu"], button[class*="burger"], button[class*="hamburger"], [class*="menu-toggle"], [class*="mobile-menu"]',
  ) as HTMLElement | null;
  const nav = {
    present: !!navEl,
    linkCount: navLinks.length,
    position: navCs?.position ?? "static",
    sticky: !!navCs && (navCs.position === "sticky" || navCs.position === "fixed"),
    hasToggle: !!toggle,
    toggleLabel: short(toggle ? `${toggle.getAttribute("aria-label") ?? ""} ${(toggle.textContent ?? "").trim()}` : "", 80),
    links: navLinks.map((a) => ({
      text: short((a.textContent ?? "").trim(), 80),
      href: abs(a.getAttribute("href")),
    })),
  };

  // ---- Interaction evidence ----
  const interactions: import("@/types/evidence").InteractionEvidence[] = [];
  const addInteraction = (
    type: string,
    selector: string,
    label: string,
    description: string,
    evidence: Record<string, string | number | boolean>,
    confidence: "observed" | "inferred" = "observed",
  ) => {
    if (interactions.length >= 40) return;
    interactions.push({ type, selector, label, description, evidence, confidence });
  };

  const countSelector = (selector: string) => document.querySelectorAll(selector).length;
  const navToggleCount = countSelector(
    'button[aria-expanded], [aria-controls][class*="menu"], button[class*="burger"], button[class*="hamburger"], [class*="menu-toggle"], [class*="mobile-menu"]',
  );
  if (navToggleCount > 0) {
    addInteraction(
      "mobile-navigation",
      "header button[aria-expanded], [class*=menu-toggle]",
      "Mobile navigation toggle",
      "A navigation toggle control is present. It is expected to open a collapse/slide-out menu on small viewports.",
      { toggleCount: navToggleCount, ariaExpandedValues: Array.from(document.querySelectorAll("[aria-expanded]")).slice(0, 5).map((el) => el.getAttribute("aria-expanded") ?? "").join(",") },
      "observed",
    );
  }

  const dropdownCount = countSelector('[aria-haspopup]:not([aria-haspopup="false"]), details');
  if (dropdownCount > 0) {
    addInteraction(
      "dropdown",
      '[aria-haspopup], details',
      "Dropdown / disclosure controls",
      "Menu or disclosure elements expose expandable content.",
      { count: dropdownCount, ariaHaspopup: countSelector("[aria-haspopup]"), details: countSelector("details") },
      "observed",
    );
  }

  const tabs = countSelector('[role="tablist"], [role="tab"]');
  if (tabs > 0) {
    addInteraction(
      "tabs",
      '[role="tablist"], [role="tab"]',
      "Tabbed interface",
      "ARIA tab roles indicate a tabbed content pattern.",
      { tabCount: countSelector('[role="tab"]'), tablistCount: countSelector('[role="tablist"]') },
      "observed",
    );
  }

  const accordions = countSelector("details, [aria-expanded][class*=accordion], [class*=accordion] [aria-expanded]");
  if (accordions > 0) {
    addInteraction(
      "accordion",
      "details, [class*=accordion]",
      "Accordion / expandable content",
      "Collapsible content sections are present, typically used for FAQs.",
      { count: accordions },
      accordions > 0 ? "observed" : "inferred",
    );
  }

  const carouselSel = '[class*="carousel"], [class*="swiper"], [class*="slick"], [class*="splide"], [class*="glide"], [class*="embla"], [aria-roledescription="carousel"]';
  const carousels = countSelector(carouselSel);
  if (carousels > 0) {
    addInteraction(
      "carousel",
      carouselSel,
      "Carousel / slider",
      "A sliding content component is present. Autoplay, loop and control behaviour must be verified manually.",
      { count: carousels },
      "inferred",
    );
  }

  if (nav.sticky) {
    addInteraction(
      "sticky-navigation",
      "header, nav",
      "Sticky navigation",
      `The primary navigation uses position:${nav.position}.`,
      { position: nav.position },
      "observed",
    );
  }

  const interactiveEls = Array.from(
    document.querySelectorAll("a, button, [role=button], input, textarea, select"),
  ).slice(0, 1500);
  const transitioned = interactiveEls.filter((el) => {
    const cs = getComputedStyle(el);
    return cs.transitionDuration && cs.transitionDuration !== "0s" && cs.transitionProperty !== "none";
  }).length;
  if (transitioned > 0) {
    addInteraction(
      "css-transitions",
      "button, a, .card",
      "CSS transitions",
      "Interactive elements animate state changes with CSS transitions.",
      { elementCount: transitioned },
      "observed",
    );
  }

  if (hoverStyles.length > 0) {
    addInteraction(
      "hover-states",
      hoverStyles.map((h) => h.selector).join(", ").slice(0, 400),
      "Hover states",
      hoverStyles.map((h) => `${h.selector} → ${h.declarations}`).join(" | ").slice(0, 900),
      { rules: hoverStyles.length },
      "observed",
    );
  }

  const animated = allElements.slice(0, 3000).filter((el) => {
    const cs = getComputedStyle(el);
    return cs.animationName && cs.animationName !== "none";
  }).length;
  const scrollHints = Array.from(
    document.querySelectorAll('[class*="aos"], [class*="wow"], [class*="reveal"], [class*="animate"], [data-scroll]'),
  ).length;
  if (animated > 0 || scrollHints > 0) {
    addInteraction(
      "scroll-animations",
      '[class*=aos], [class*=reveal], [data-scroll], [style*=animation]',
      "Scroll / entrance animations",
      "Elements carry animation classes or active CSS animations, suggesting entrance or scroll-triggered effects.",
      { animatedElements: animated, scrollHintElements: scrollHints },
      scrollHints > 0 ? "inferred" : "observed",
    );
  }

  if (countSelector("dialog, [aria-modal=true]") > 0) {
    addInteraction(
      "modal",
      "dialog, [aria-modal=true]",
      "Modal / dialog",
      "A modal dialog pattern is present.",
      { count: countSelector("dialog, [aria-modal=true]") },
      "observed",
    );
  }

  const fixed = allElements.slice(0, 3000).filter((el) => getComputedStyle(el).position === "fixed").length;
  if (fixed > 0) {
    addInteraction(
      "fixed-elements",
      "position:fixed",
      "Fixed-position elements",
      "Fixed overlays or floating UI are present.",
      { count: fixed },
      "observed",
    );
  }

  if (forms.length > 0) {
    addInteraction(
      "form",
      "form",
      "Form",
      "The page contains a form. Fields were inventoried without submitting anything.",
      { forms: forms.length, fields: forms.reduce((sum, f) => sum + f.fieldCount, 0) },
      "observed",
    );
  }

  const lazyImages = countSelector('img[loading="lazy"]');
  if (lazyImages > 0) {
    addInteraction(
      "lazy-loading",
      'img[loading="lazy"]',
      "Lazy-loaded images",
      "Images defer loading until they approach the viewport.",
      { count: lazyImages },
      "observed",
    );
  }

  const parallax = allElements.slice(0, 3000).filter((el) => getComputedStyle(el).backgroundAttachment === "fixed").length;
  if (parallax > 0) {
    addInteraction(
      "parallax",
      "[style*=background-attachment]",
      "Parallax background",
      "Background images use fixed attachment, a parallax-style effect.",
      { count: parallax },
      "observed",
    );
  }

  if (getComputedStyle(document.documentElement).scrollBehavior === "smooth") {
    addInteraction(
      "smooth-scroll",
      "html",
      "Smooth scrolling",
      "The document enables smooth anchor scrolling.",
      { scrollBehavior: "smooth" },
      "observed",
    );
  }

  // ---- Visibility map for responsive comparison ----
  const visibility: import("@/types/evidence").VisibilityEntry[] = [];
  const domPath = (el: Element): string => {
    const parts: string[] = [];
    let current: Element | null = el;
    let guard = 0;
    while (current && current !== document.body && guard < 7) {
      const tag = current.tagName.toLowerCase();
      const parent: Element | null = current.parentElement;
      let index = 1;
      if (parent) {
        for (const sibling of Array.from(parent.children)) {
          if (sibling === current) break;
          if (sibling.tagName === current.tagName) index++;
        }
      }
      parts.unshift(`${tag}:nth-of-type(${index})`);
      current = parent;
      guard++;
    }
    return parts.join(">");
  };

  for (const el of allElements.slice(0, 4000)) {
    const tag = el.tagName.toLowerCase();
    const text = (el.textContent ?? "").trim();
    if (!text && !["nav", "header", "footer", "aside", "section", "form", "img", "button"].includes(tag)) {
      continue;
    }
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    visibility.push({
      path: domPath(el),
      tag,
      visible:
        cs.display !== "none" &&
        cs.visibility !== "hidden" &&
        Number(cs.opacity || "1") > 0 &&
        r.width > 1 &&
        r.height > 1,
      display: cs.display,
      width: Math.round(r.width),
      height: Math.round(r.height),
      text: short(text, 80),
    });
    if (visibility.length >= 1600) break;
  }

  // ---- Responsive metrics ----
  const gridColumns = new Map<string, number>();
  const fontRange = { min: Number.POSITIVE_INFINITY, max: 0 };
  for (const el of allElements.slice(0, 3000)) {
    const cs = getComputedStyle(el);
    if (cs.display === "grid" && cs.gridTemplateColumns && !cs.gridTemplateColumns.includes("none")) {
      bump(gridColumns, cs.gridTemplateColumns);
    }
    if ((el.textContent ?? "").trim()) {
      const size = parseFloat(cs.fontSize);
      if (size > 0) {
        fontRange.min = Math.min(fontRange.min, size);
        fontRange.max = Math.max(fontRange.max, size);
      }
    }
  }
  if (!Number.isFinite(fontRange.min)) fontRange.min = 0;

  const headingSizes = Array.from(document.querySelectorAll("h1, h2"))
    .slice(0, 40)
    .map((el) => parseFloat(getComputedStyle(el).fontSize))
    .filter((n) => Number.isFinite(n));

  const metaSelect = (selector: string, attr = "content"): string =>
    document.querySelector(selector)?.getAttribute(attr) ?? "";

  const jsonLdTypes: string[] = [];
  for (const script of Array.from(document.querySelectorAll('script[type="application/ld+json"]')).slice(0, 20)) {
    try {
      const data = JSON.parse(script.textContent ?? "{}");
      const list = Array.isArray(data) ? data : [data];
      for (const item of list) {
        if (item && typeof item === "object" && "@type" in item) {
          const type = (item as { "@type": unknown })["@type"];
          if (typeof type === "string") jsonLdTypes.push(type);
          else if (Array.isArray(type)) jsonLdTypes.push(...type.filter((t): t is string => typeof t === "string"));
        }
      }
    } catch {
      // Invalid JSON-LD is ignored; the absence is meaningful evidence.
    }
  }

  const licenseHrefs = Array.from(document.querySelectorAll('a[rel~="license"], link[rel~="license"]'))
    .map((el) => el.getAttribute("href") ?? el.getAttribute("rel") ?? "")
    .filter(Boolean)
    .slice(0, 10);

  const textContent = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim();
  const headingTexts = (selector: string) =>
    Array.from(document.querySelectorAll(selector))
      .slice(0, 20)
      .map((el) => short((el.textContent ?? "").trim(), 160))
      .filter(Boolean);

  const meta = {
    title: short(document.title ?? "", 200),
    description: short(metaSelect('meta[name="description"]'), 400),
    canonical: abs(document.querySelector('link[rel="canonical"]')?.getAttribute("href")),
    lang: document.documentElement.lang ?? "",
    viewportMeta: metaSelect('meta[name="viewport"]'),
    favicon: abs(
      document.querySelector('link[rel~="icon"]')?.getAttribute("href") ??
        document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"),
    ),
    ogTitle: short(metaSelect('meta[property="og:title"]'), 200),
    ogDescription: short(metaSelect('meta[property="og:description"]'), 400),
    ogImage: metaSelect('meta[property="og:image"]'),
    twitterCard: metaSelect('meta[name="twitter:card"]'),
    robotsMeta: metaSelect('meta[name="robots"]'),
    h1: headingTexts("h1"),
    h2: headingTexts("h2"),
    h3: headingTexts("h3"),
    headingCount: document.querySelectorAll("h1,h2,h3,h4,h5,h6").length,
    wordCount: textContent ? textContent.split(" ").length : 0,
    jsonLdTypes: [...new Set(jsonLdTypes)],
    licenseHrefs,
    themeColor: metaSelect('meta[name="theme-color"]'),
  };

  return {
    url: location.href,
    finalUrl: location.href,
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      name: viewportName,
    },
    meta,
    outline,
    styles: {
      colors: [...colorMap.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 50)
        .map(([value, entry]) => ({ value, ...entry })),
      fonts: [...fontMap.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 20)
        .map(([family, entry]) => ({
          family,
          count: entry.count,
          weights: [...entry.weights].sort((a, b) => a - b),
          sizes: [...entry.sizes].sort((a, b) => a - b),
        })),
      fontSizes: topValues(fontSizes),
      fontWeights: topValues(fontWeights),
      lineHeights: topValues(lineHeights),
      letterSpacings: topValues(letterSpacings),
      paddings: topValues(paddings),
      margins: topValues(margins),
      gaps: topValues(gaps),
      radii: topValues(radii),
      borders: topValues(borders),
      shadows: topValues(shadows),
      containers: topValues(containers),
      gradients: topValues(gradients),
      buttonStyles: [...buttonMap.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 12)
        .map((entry) => ({ ...(entry.data as unknown as import("@/types/evidence").ButtonStyle), count: entry.count } as import("@/types/evidence").ButtonStyle)),
      cardStyles: [...cardMap.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 12)
        .map((entry) => ({ ...(entry.data as unknown as import("@/types/evidence").CardStyle), count: entry.count } as import("@/types/evidence").CardStyle)),
      cssVariables: topValues(cssVariables, 60),
    },
    assets,
    links,
    interactions,
    forms,
    nav,
    responsive: {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0),
      scrollHeight: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0),
      hasHorizontalOverflow:
        Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) >
        window.innerWidth + 2,
      visibility,
      gridColumns: topValues(gridColumns, 20),
      fontSizeRange: { min: fontRange.min, max: fontRange.max },
      headingSizes: headingSizes.length
        ? { min: Math.min(...headingSizes), max: Math.max(...headingSizes) }
        : null,
      nav,
    },
    metrics: {
      elementCount: sampledCount,
      imageCount: imageEls.length,
      linkCount: links.length,
      parseMs: Math.round(performance.now() - start),
    },
  };
}

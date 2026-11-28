import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import {
  components as componentsTable,
  designTokens,
  interactions as interactionsTable,
  pageSnapshots,
  pages as pagesTable,
  projects as projectsTable,
} from "@/lib/db/schema";
import { packageDir } from "@/lib/storage";
import { getAppSettings, type AppSettings } from "@/lib/settings";

export interface OllamaModel {
  name: string;
  size: number | null;
  family: string;
}

const VISION_HINTS = ["llava", "vision", "moondream", "gemma3", "qwen2.5vl", "qwen2.5-vl", "minicpm-v", "bakllava"];

export function looksLikeVisionModel(model: string): boolean {
  const lower = model.toLowerCase();
  return VISION_HINTS.some((hint) => lower.includes(hint));
}

export async function listOllamaModels(settings: AppSettings): Promise<{
  ok: boolean;
  models: OllamaModel[];
  error: string | null;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${settings.ollamaUrl.replace(/\/+$/, "")}/api/tags`, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!response.ok) {
      return { ok: false, models: [], error: `Ollama returned HTTP ${response.status}` };
    }
    const data = (await response.json()) as {
      models?: { name?: string; size?: number; details?: { family?: string } }[];
    };
    const models = (data.models ?? [])
      .filter((m): m is { name: string; size?: number; details?: { family?: string } } => !!m.name)
      .map((m) => ({
        name: m.name,
        size: typeof m.size === "number" ? m.size : null,
        family: m.details?.family ?? "",
      }));
    return { ok: true, models, error: null };
  } catch (err) {
    return {
      ok: false,
      models: [],
      error:
        err instanceof Error
          ? err.name === "AbortError"
            ? "Ollama did not respond within 4 seconds"
            : err.message
          : "Could not reach Ollama",
    };
  } finally {
    clearTimeout(timer);
  }
}

const aiResponseSchema = z.object({
  summary: z.string().min(1).max(6000),
  visualHierarchy: z.string().max(4000).default(""),
  pageSummaries: z
    .array(
      z.object({
        url: z.string(),
        summary: z.string().max(2000),
        sectionTypes: z.array(z.string()).max(20).default([]),
      }),
    )
    .max(40)
    .default([]),
  components: z
    .array(
      z.object({
        name: z.string().max(200),
        purpose: z.string().max(1500),
        recreation: z.string().max(2000),
      }),
    )
    .max(40)
    .default([]),
  designPatterns: z.array(z.string().max(800)).max(30).default([]),
  recreationInstructions: z.array(z.string().max(1500)).max(40).default([]),
});

export type AiInterpretation = z.infer<typeof aiResponseSchema>;

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

async function buildEvidenceDigest(projectId: string): Promise<{ digest: string; urls: string[]; screenshotPaths: string[] }> {
  const db = getDb();
  const pages = db.select().from(pagesTable).where(eq(pagesTable.projectId, projectId)).all();
  const analyzed = pages.filter((p) => p.status === "analyzed");
  const tokens = db.select().from(designTokens).where(eq(designTokens.projectId, projectId)).all();
  const components = db.select().from(componentsTable).where(eq(componentsTable.projectId, projectId)).all();
  const interactions = db.select().from(interactionsTable).where(eq(interactionsTable.projectId, projectId)).all();
  const snapshots = db
    .select()
    .from(pageSnapshots)
    .innerJoin(pagesTable, eq(pageSnapshots.pageId, pagesTable.id))
    .where(eq(pagesTable.projectId, projectId))
    .all()
    .filter((r) => r.pages.status === "analyzed");

  const tokenSummary = tokens
    .filter((t) => ["color", "font", "spacing", "radius", "shadow", "button", "layout"].includes(t.category))
    .map((t) => `${t.category}.${t.name} = ${truncate(t.value, 120)} (${t.source}, used ${t.count}×)`)
    .join("\n");

  const pageSummary = analyzed
    .map((p) => {
      const snap = snapshots.find((s) => s.pages.id === p.id && s.page_snapshots.viewport === "desktop");
      const evidence = snap?.page_snapshots.evidenceJson as
        | { meta?: { h1?: string[]; h2?: string[] }; outline?: { heading: string; headingLevel: number }[] }
        | undefined;
      const headings = [
        ...(evidence?.meta?.h1 ?? []).slice(0, 2),
        ...(evidence?.meta?.h2 ?? []).slice(0, 6),
      ];
      const outlineHeadings =
        evidence?.outline
          ?.map((s) => (s.heading ? `H${s.headingLevel || "?"} ${s.heading}` : ""))
          .filter(Boolean)
          .slice(0, 10) ?? [];
      return `- ${p.url} | category=${p.category} | depth=${p.depth} | title="${p.title ?? ""}"\n  headings: ${[...new Set([...headings, ...outlineHeadings])].slice(0, 10).join(" / ")}`;
    })
    .join("\n");

  const componentSummary = components
    .slice(0, 40)
    .map((c) => `- [${c.type}] ${c.name} — ${c.occurrences} occurrences across ${c.pageCount} page(s)`)
    .join("\n");

  const interactionTypes = [...new Set(interactions.map((i) => i.type))];

  const digest = `PROJECT
Analysed pages: ${analyzed.length}
Pages:
${pageSummary}

DESIGN TOKENS (measured from computed styles):
${tokenSummary || "None"}

DETERMINISTIC COMPONENT CANDIDATES:
${componentSummary || "None"}

OBSERVED INTERACTIONS:
${interactionTypes.join(", ") || "None"}

RESPONSIVE NOTES:
${analyzed
  .filter((p) => p.responsiveJson)
  .map((p) => `${p.url}: ${JSON.stringify(p.responsiveJson).slice(0, 500)}`)
  .slice(0, 6)
  .join("\n") || "No mobile capture"}`;

  const screenshotPaths = analyzed
    .map((p) => {
      const snap = snapshots.find((s) => s.pages.id === p.id && s.page_snapshots.viewport === "desktop");
      return snap?.page_snapshots.screenshotPath ?? null;
    })
    .filter((v): v is string => !!v)
    .slice(0, 2);

  return { digest, urls: analyzed.map((p) => p.url), screenshotPaths };
}

/**
 * Uses a local Ollama model to interpret deterministic evidence. This never
 * replaces measurement: output is stored separately and clearly attributed.
 */
export async function interpretProject(
  projectId: string,
  settings: AppSettings,
): Promise<{ status: "completed" | "unavailable" | "failed"; model: string | null; error: string | null; interpretation: AiInterpretation | null }> {
  const db = getDb();
  if (!settings.aiEnabled) {
    return { status: "unavailable", model: null, error: "AI interpretation is disabled in settings", interpretation: null };
  }
  const available = await listOllamaModels(settings);
  if (!available.ok) {
    return { status: "unavailable", model: null, error: available.error, interpretation: null };
  }
  if (available.models.length === 0) {
    return {
      status: "unavailable",
      model: null,
      error: "Ollama is running but no models are installed. Run `ollama pull llama3.2`.",
      interpretation: null,
    };
  }

  const model =
    (settings.ollamaModel && available.models.find((m) => m.name === settings.ollamaModel)?.name) ||
    (settings.ollamaModel && available.models.some((m) => m.name.startsWith(settings.ollamaModel))
      ? available.models.find((m) => m.name.startsWith(settings.ollamaModel))!.name
      : "") ||
    available.models[0].name;

  const { digest, urls, screenshotPaths } = await buildEvidenceDigest(projectId);
  const prompt = `You are interpreting measured website evidence for a reconstruction package.
Use ONLY the evidence below. Never invent sections, colours, fonts, assets, copy or URLs that are not present.
If something is unknown, say "unknown".
Return strict JSON with exactly this shape:
{
  "summary": "concise interpretation of the site's visual identity and page architecture",
  "visualHierarchy": "how typography, colour and layout establish hierarchy",
  "pageSummaries": [{"url": "must match a provided URL", "summary": "...", "sectionTypes": ["hero", "features"]}],
  "components": [{"name": "...", "purpose": "...", "recreation": "implementation guidance"}],
  "designPatterns": ["..."],
  "recreationInstructions": ["ordered, concrete steps for rebuilding the site"]
}
Valid page URLs: ${urls.slice(0, 40).join(", ")}

EVIDENCE:
${digest}`;

  const images: string[] = [];
  if (settings.aiSendScreenshots && looksLikeVisionModel(model)) {
    for (const rel of screenshotPaths) {
      try {
        const abs = path.join(packageDir(projectId), rel);
        const buffer = await fs.readFile(abs);
        if (buffer.byteLength < 3 * 1024 * 1024) images.push(buffer.toString("base64"));
      } catch {
        // screenshots are optional
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180_000);
  try {
    const response = await fetch(`${settings.ollamaUrl.replace(/\/+$/, "")}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        options: { temperature: 0.1, num_predict: 3000 },
        messages: [
          {
            role: "system",
            content:
              "You are a senior web architect. You interpret measured evidence only. Output valid JSON, no markdown fences.",
          },
          { role: "user", content: prompt, ...(images.length ? { images } : {}) },
        ],
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return { status: "failed", model, error: `Ollama HTTP ${response.status}: ${text.slice(0, 300)}`, interpretation: null };
    }
    const data = (await response.json()) as { message?: { content?: string } };
    const raw = data.message?.content ?? "";
    let parsedJson: unknown;
    try {
      const start = raw.indexOf("{");
      const end = raw.lastIndexOf("}");
      parsedJson = JSON.parse(start >= 0 && end > start ? raw.slice(start, end + 1) : raw);
    } catch {
      return { status: "failed", model, error: "AI returned invalid JSON; deterministic results are unaffected", interpretation: null };
    }
    const validated = aiResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return {
        status: "failed",
        model,
        error: `AI response failed schema validation: ${validated.error.issues[0]?.message ?? "unknown"}`,
        interpretation: null,
      };
    }

    const allowedUrls = new Set(urls);
    const interpretation = {
      ...validated.data,
      pageSummaries: validated.data.pageSummaries.filter((p) => allowedUrls.has(p.url)),
    };

    db.update(projectsTable)
      .set({
        aiStatus: "completed",
        aiSummary: JSON.stringify(interpretation),
        aiModel: model,
        aiAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(projectsTable.id, projectId))
      .run();

    for (const pageSummary of interpretation.pageSummaries) {
      const page = db.select().from(pagesTable).where(eq(pagesTable.url, pageSummary.url)).get();
      if (!page || page.projectId !== projectId) continue;
      db.update(pageSnapshots)
        .set({ aiInterpretation: pageSummary.summary, aiModel: model })
        .where(eq(pageSnapshots.pageId, page.id))
        .run();
    }

    return { status: "completed", model, error: null, interpretation };
  } catch (err) {
    return {
      status: "unavailable",
      model,
      error: err instanceof Error ? (err.name === "AbortError" ? "AI request timed out" : err.message) : "AI request failed",
      interpretation: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function parseStoredAiSummary(value: string | null): AiInterpretation | null {
  if (!value) return null;
  try {
    const parsed = aiResponseSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

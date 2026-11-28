import { z } from "zod";
import { apiError, json } from "@/lib/http";
import { getAppSettings } from "@/lib/settings";
import { listOllamaModels, looksLikeVisionModel } from "@/lib/ai/ollama";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  ollamaUrl: z.string().trim().url().optional(),
  ollamaModel: z.string().trim().max(200).optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = schema.parse(body);
    const settings = { ...getAppSettings(), ...parsed };
    const result = await listOllamaModels(settings);
    return json({
      ...result,
      selectedModel: settings.ollamaModel || result.models[0]?.name || null,
      visionCapable: looksLikeVisionModel(settings.ollamaModel || result.models[0]?.name || ""),
    });
  } catch (err) {
    return apiError(err);
  }
}

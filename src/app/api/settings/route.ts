import { z } from "zod";
import { apiError, json } from "@/lib/http";
import { getAppSettings, saveAppSettings } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  ollamaUrl: z.string().trim().url().optional(),
  ollamaModel: z.string().trim().max(200).optional(),
  aiEnabled: z.boolean().optional(),
  aiSendScreenshots: z.boolean().optional(),
});

export async function GET() {
  try {
    return json({ settings: getAppSettings() });
  } catch (err) {
    return apiError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const patch = schema.parse(body);
    const settings = saveAppSettings(patch);
    return json({ settings });
  } catch (err) {
    return apiError(err);
  }
}

import { NextRequest } from "next/server";
import { apiError, json } from "@/lib/http";
import { checkWebsite } from "@/lib/crawler/check";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ url: z.string().trim().min(1).max(2048) });

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = schema.parse(body);
    const result = await checkWebsite(parsed.url);
    return json(result);
  } catch (err) {
    return apiError(err);
  }
}

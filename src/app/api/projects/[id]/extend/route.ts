import { NextRequest } from "next/server";
import { apiError, HttpError, json } from "@/lib/http";
import { extendProjectExpiry } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await request.json().catch(() => ({}));
    const minutes = Number(body.minutes);
    if (minutes !== 5 && minutes !== 10) {
      throw new HttpError(400, "minutes must be 5 or 10");
    }
    const project = extendProjectExpiry(id, minutes);
    return json({ project });
  } catch (err) {
    return apiError(err);
  }
}

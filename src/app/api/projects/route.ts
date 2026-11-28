import { NextRequest } from "next/server";
import { apiError, json } from "@/lib/http";
import { createProject, listProjects } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "127.0.0.1";
}

export async function GET(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    return json({ projects: listProjects(clientIp) });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const clientIp = getClientIp(request);
    const { project, jobId } = await createProject({
      url: String(body.url ?? ""),
      name: typeof body.name === "string" ? body.name : undefined,
      options: body.options,
      clientIp,
    });
    return json({ project, jobId }, 201);
  } catch (err) {
    return apiError(err);
  }
}

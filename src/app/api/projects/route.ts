import { NextRequest } from "next/server";
import { apiError, json } from "@/lib/http";
import { createProject, listProjects } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ projects: listProjects() });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const { project, jobId } = await createProject({
      url: String(body.url ?? ""),
      name: typeof body.name === "string" ? body.name : undefined,
      options: body.options,
    });
    return json({ project, jobId }, 201);
  } catch (err) {
    return apiError(err);
  }
}

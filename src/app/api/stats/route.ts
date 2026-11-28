import { apiError, json } from "@/lib/http";
import { getDashboardStats } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ stats: getDashboardStats() });
  } catch (err) {
    return apiError(err);
  }
}

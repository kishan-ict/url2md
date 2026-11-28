import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { UnsafeUrlError } from "@/lib/security/ssrf";
import { AnalysisBusyError } from "@/lib/jobs/controller";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function apiError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return json({ error: error.message }, error.status);
  }
  if (error instanceof AnalysisBusyError) {
    return json({ error: error.message, activeJobId: error.activeJobId }, 409);
  }
  if (error instanceof ZodError) {
    return json(
      {
        error: "Validation failed",
        issues: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      400,
    );
  }
  if (error instanceof UnsafeUrlError) {
    return json({ error: error.message }, 400);
  }
  const message = error instanceof Error ? error.message : "Unexpected server error";
  if (/not found/i.test(message)) return json({ error: message }, 404);
  console.error("[api]", error);
  return json({ error: message }, 500);
}

export function iso(value: Date | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  try {
    return new Date(value).toISOString();
  } catch {
    return null;
  }
}

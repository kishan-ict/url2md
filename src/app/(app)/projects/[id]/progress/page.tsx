"use client";

import { useEffect, useRef } from "react";
import {
  Activity,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Pause,
  Play,
  Square,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/app/empty-state";
import { useProject } from "@/components/project/project-context";

const PHASES = [
  { key: "discovery", label: "Discovery", description: "Robots, sitemap and start URL" },
  { key: "analyzing", label: "Page analysis", description: "Render, measure and capture evidence" },
  { key: "aggregating", label: "Aggregation", description: "Tokens, components and responsive diff" },
  { key: "ai", label: "AI interpretation", description: "Optional local Ollama pass" },
  { key: "documenting", label: "Documentation", description: "Reconstruction package generation" },
  { key: "completed", label: "Complete", description: "Evidence ready for review" },
];

const PHASE_ORDER = ["queued", "discovery", "analyzing", "aggregating", "ai", "documenting", "completed"];

function formatTime(value: string | null): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleTimeString();
  } catch {
    return value;
  }
}

export default function ProgressPage() {
  const { status, loading, pause, resume, cancel, busy } = useProject();
  const logRef = useRef<HTMLDivElement>(null);

  const job = status?.job;
  const events = status?.events ?? [];
  const phaseIndex = job ? Math.max(0, PHASE_ORDER.indexOf(job.phase)) : -1;

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [events.length]);

  if (loading && !job) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (!job) {
    return (
      <EmptyState
        icon={Activity}
        title="No analysis job"
        description="Run an analysis to see live progress, crawl events and failure details."
      />
    );
  }

  const active = ["queued", "running", "pausing", "cancelling"].includes(job.status);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Live analysis</CardTitle>
              <CardDescription>{job.message}</CardDescription>
            </div>
            <StatusBadge status={job.status} />
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px]">
                <span className="text-muted">Overall progress</span>
                <span className="font-mono text-faint">{Math.round(job.progress)}%</span>
              </div>
              <Progress value={job.progress} className="h-2" />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Discovered", value: job.pagesDiscovered },
                { label: "Analysed", value: job.pagesAnalyzed },
                { label: "Failed", value: job.pagesFailed },
                { label: "Skipped", value: job.pagesSkipped },
              ].map((stat) => (
                <div key={stat.label} className="rounded-lg border border-line bg-[#0b0d10] px-3 py-2.5">
                  <div className="font-mono text-lg text-ink">{stat.value}</div>
                  <div className="text-[11px] text-faint">{stat.label}</div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {job.status === "running" ? (
                <Button variant="secondary" size="sm" onClick={pause} disabled={busy !== null}>
                  <Pause /> Pause
                </Button>
              ) : null}
              {job.status === "paused" ? (
                <Button variant="accent" size="sm" onClick={resume} disabled={busy !== null}>
                  <Play /> Resume
                </Button>
              ) : null}
              {active ? (
                <Button variant="destructive" size="sm" onClick={cancel} disabled={busy !== null}>
                  <Square /> Cancel
                </Button>
              ) : null}
              {job.status === "running" ? (
                <span className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] text-accent">
                  <Loader2 className="size-3.5 animate-spin" /> Working
                </span>
              ) : null}
            </div>

            {job.error ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-3 text-[12.5px] text-danger">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                <span>{job.error}</span>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Event log</CardTitle>
            <CardDescription>Newest last. Capped at the most recent 100 events.</CardDescription>
          </CardHeader>
          <CardContent>
            <div
              ref={logRef}
              className="max-h-[26rem] overflow-y-auto rounded-lg border border-line bg-[#08090b] p-3 font-mono text-[11.5px] leading-relaxed"
            >
              {events.length === 0 ? (
                <p className="text-faint">No events recorded yet.</p>
              ) : (
                events.map((event) => (
                  <div key={event.id} className="flex gap-2 py-0.5">
                    <span className="shrink-0 text-faint">{formatTime(event.createdAt)}</span>
                    <span
                      className={`shrink-0 ${
                        event.level === "error"
                          ? "text-danger"
                          : event.level === "warn"
                            ? "text-warning"
                            : "text-accent"
                      }`}
                    >
                      {event.level.toUpperCase()}
                    </span>
                    <span className="whitespace-pre-wrap text-[#c3c9d1]">{event.message}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Pipeline</CardTitle>
            <CardDescription>Each stage persists its own results so partial crawls remain useful.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {PHASES.map((phase, index) => {
              const target = PHASE_ORDER.indexOf(phase.key);
              const done = job.status === "completed" ? true : phaseIndex > target;
              const current = job.phase === phase.key && job.status !== "completed";
              return (
                <div key={phase.key} className="flex gap-3 py-2">
                  <div className="mt-0.5">
                    {done ? (
                      <CheckCircle2 className="size-4 text-success" />
                    ) : current ? (
                      <Loader2 className="size-4 animate-spin text-accent" />
                    ) : (
                      <Circle className="size-4 text-faint" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className={`text-[12.5px] ${current || done ? "text-ink" : "text-muted"}`}>{phase.label}</div>
                    <div className="text-[11px] text-faint">{phase.description}</div>
                  </div>
                  {current ? <span className="ml-auto text-[10.5px] text-accent">now</span> : null}
                  {done && !current ? (
                    <span className="ml-auto text-[10.5px] text-faint">{index + 1}/{PHASES.length}</span>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Job details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-[12px]">
            {[
              ["Job", job.id.slice(0, 8)],
              ["Started", formatTime(job.startedAt)],
              ["Finished", formatTime(job.finishedAt)],
              ["Max pages", String(job.options.maxPages)],
              ["Max depth", String(job.options.maxDepth)],
              ["Concurrency", String(job.options.concurrency)],
              ["Mobile pass", job.options.analyzeMobile ? "On" : "Off"],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                <span className="text-faint">{label}</span>
                <span className="font-mono text-muted">{value}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex items-center gap-1.5 px-1 text-[11px] text-faint">
          <Clock className="size-3" />
          Progress refreshes automatically every 1.5 seconds while the job is active.
        </div>
      </div>
    </div>
  );
}

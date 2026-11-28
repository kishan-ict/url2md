"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Boxes,
  FileText,
  Globe,
  LayoutDashboard,
  Palette,
  Plus,
  ScanSearch,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { ProjectSummary, StatsResponse } from "@/types/api";

function formatDate(value: string | null): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

const STAT_CARDS = [
  { key: "projects", label: "Projects", icon: LayoutDashboard },
  { key: "analyzedPages", label: "Analysed pages", icon: Globe },
  { key: "tokens", label: "Design tokens", icon: Palette },
  { key: "components", label: "Components", icon: Sparkles },
  { key: "assets", label: "Assets", icon: Boxes },
  { key: "exports", label: "Exports", icon: FileText },
] as const;

export default function DashboardPage() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [stats, setStats] = useState<StatsResponse["stats"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [projectData, statsData] = await Promise.all([
        apiRequest<{ projects: ProjectSummary[] }>("/api/projects"),
        apiRequest<StatsResponse>("/api/stats"),
      ]);
      setProjects(projectData.projects);
      setStats(statsData.stats);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasActive = projects.some((project) =>
    ["queued", "analyzing", "pausing", "cancelling"].includes(project.status),
  );

  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(() => void load(true), 2500);
    return () => clearInterval(timer);
  }, [hasActive, load]);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">Dashboard</h1>
          <p className="mt-1 text-[13px] text-muted">
            Whole-site analyses stored on this machine. Nothing leaves your network unless you enable a local Ollama model.
          </p>
        </div>
        <Button variant="accent" asChild>
          <Link href="/projects/new">
            <Plus /> New analysis
          </Link>
        </Button>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {STAT_CARDS.map((card) => {
          const Icon = card.icon;
          const value = stats ? stats[card.key] : null;
          return (
            <Card key={card.key}>
              <CardContent className="flex items-center gap-3.5 pt-5">
                <div className="flex size-9 items-center justify-center rounded-lg border border-line bg-elevated text-faint">
                  <Icon className="size-4" />
                </div>
                <div>
                  <div className="font-mono text-lg text-ink">{value === null ? "—" : value.toLocaleString()}</div>
                  <div className="text-[11.5px] text-muted">{card.label}</div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-ink">Projects</h2>
          <span className="font-mono text-[11px] text-faint">{projects.length} total</span>
        </div>

        {loading && projects.length === 0 ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-xl border border-line bg-panel/60" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <EmptyState
            icon={ScanSearch}
            title="No analyses yet"
            description="Start with any public URL. Sitecraft Intel crawls the accessible site, measures the rendered design and builds a reconstruction package."
            action={
              <Button variant="accent" asChild>
                <Link href="/projects/new">
                  <Plus /> Analyse a website
                </Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {projects.map((project) => {
              const active = ["queued", "analyzing", "pausing", "cancelling"].includes(project.status);
              const job = project.job;
              return (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="block rounded-xl border border-line bg-panel transition-colors hover:border-line-strong"
                >
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-[14px] font-medium text-ink">{project.name}</h3>
                        <StatusBadge status={job?.status ?? project.status} />
                        {project.aiStatus === "ready" ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] text-accent">
                            <Sparkles className="size-3" /> AI notes
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 truncate text-[12px] text-faint">{project.url}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted">
                        <span>{project.counts.analyzed.toLocaleString()} analysed</span>
                        <span>{project.counts.tokens} tokens</span>
                        <span>{project.counts.components} components</span>
                        <span>{project.counts.assets} assets</span>
                        <span className="text-faint">Updated {formatDate(project.updatedAt)}</span>
                      </div>
                      {active && job ? (
                        <div className="mt-3 max-w-xl">
                          <div className="mb-1 flex justify-between text-[11px] text-muted">
                            <span className="truncate">{job.message}</span>
                            <span className="ml-3 font-mono text-faint">{Math.round(job.progress)}%</span>
                          </div>
                          <Progress value={job.progress} />
                        </div>
                      ) : null}
                    </div>
                    <ArrowUpRight className="hidden size-4 shrink-0 text-faint sm:block" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

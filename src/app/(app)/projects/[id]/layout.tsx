"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, Pause, Play, RotateCcw, Square, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/app/status-badge";
import { ProjectProvider, useProject } from "@/components/project/project-context";

function ProjectHeader() {
  const { status, pause, resume, cancel, reanalyze, busy } = useProject();
  const project = status?.project;
  const job = status?.job;
  const active = ["queued", "running", "pausing", "cancelling"].includes(job?.status ?? "");

  if (!project) {
    return (
      <div className="border-b border-line px-4 py-4 sm:px-6 lg:px-8">
        <div className="skeleton h-6 w-56 rounded bg-elevated" />
        <div className="skeleton mt-2 h-4 w-80 rounded bg-elevated" />
      </div>
    );
  }

  return (
    <div className="border-b border-line bg-panel/40 px-4 py-4 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-lg font-semibold tracking-tight text-ink">{project.name}</h1>
            <StatusBadge status={job?.status ?? project.status} />
            {project.aiStatus === "ready" ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-accent">
                <Sparkles className="size-3" /> AI notes
              </span>
            ) : null}
          </div>
          <a
            href={project.url}
            target="_blank"
            rel="noreferrer noopener"
            className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate text-[12.5px] text-muted hover:text-accent"
          >
            <span className="truncate">{project.url}</span>
            <ExternalLink className="size-3 shrink-0" />
          </a>
          {job ? (
            <div className="mt-2.5 max-w-xl">
              <div className="mb-1 flex items-center justify-between text-[11.5px] text-muted">
                <span className="truncate">{job.message}</span>
                <span className="ml-3 shrink-0 font-mono text-faint">{Math.round(job.progress)}%</span>
              </div>
              <Progress value={job.progress} />
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {active && job?.status === "running" ? (
            <Button variant="secondary" size="sm" onClick={pause} disabled={busy !== null}>
              <Pause /> Pause
            </Button>
          ) : null}
          {job?.status === "paused" ? (
            <Button variant="accent" size="sm" onClick={resume} disabled={busy !== null}>
              <Play /> Resume
            </Button>
          ) : null}
          {active ? (
            <Button variant="destructive" size="sm" onClick={cancel} disabled={busy !== null}>
              <Square /> Cancel
            </Button>
          ) : null}
          {!active ? (
            <Button variant="secondary" size="sm" onClick={reanalyze} disabled={busy !== null}>
              <RotateCcw /> Re-analyse
            </Button>
          ) : null}
          <Button variant="outline" size="sm" asChild>
            <Link href={`/projects/${project.id}/export`}>Export</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

function ProjectFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <ProjectHeader />
      <div className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</div>
    </div>
  );
}

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  return (
    <ProjectProvider projectId={projectId}>
      <ProjectFrame>{children}</ProjectFrame>
    </ProjectProvider>
  );
}

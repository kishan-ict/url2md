"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Boxes,
  Clock,
  ExternalLink,
  FileText,
  LayoutTemplate,
  Palette,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { useProject } from "@/components/project/project-context";
import { apiRequest, errorMessage } from "@/lib/client-api";
import { toast } from "sonner";

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

const STAT_LINKS = [
  { key: "analyzed", label: "Analysed pages", href: "sitemap", icon: LayoutTemplate },
  { key: "tokens", label: "Design tokens", href: "design-system", icon: Palette },
  { key: "components", label: "Components", href: "components", icon: Sparkles },
  { key: "assets", label: "Assets", href: "assets", icon: Boxes },
  { key: "interactions", label: "Interactions", href: "interactions", icon: ArrowUpRight },
  { key: "exports", label: "Exports", href: "export", icon: FileText },
] as const;

export default function ProjectOverviewPage() {
  const { projectId, status, loading, error } = useProject();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [open, setOpen] = useState(false);
  const project = status?.project;
  const job = status?.job;

  if (loading && !project) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (!project) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Project unavailable"
        description={error ?? "This project could not be loaded."}
        action={
          <Button variant="secondary" asChild>
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        }
      />
    );
  }

  const counts = project.counts;

  async function extendExpiry(minutes: 5 | 10) {
    try {
      await apiRequest(`/api/projects/${projectId}/extend`, {
        method: "POST",
        body: JSON.stringify({ minutes }),
      });
      toast.success(`Extended by ${minutes} minutes`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function deleteProject() {
    setDeleting(true);
    try {
      await apiRequest(`/api/projects/${projectId}`, { method: "DELETE" });
      toast.success("Project deleted");
      router.push("/dashboard");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
      setOpen(false);
    }
  }

  return (
    <div className="space-y-6">
      {project.expiresAt ? (
        <Card className="border-line-strong bg-elevated/60">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="text-[13px] text-muted">
              Auto-deletes at <span className="font-mono text-ink">{new Date(project.expiresAt).toLocaleTimeString()}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => extendExpiry(5)}>
                +5 min
              </Button>
              <Button size="sm" variant="outline" onClick={() => extendExpiry(10)}>
                +10 min
              </Button>
              <Button size="sm" variant="destructive" onClick={deleteProject} disabled={deleting}>
                Delete now
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {STAT_LINKS.map((item) => {
          const Icon = item.icon;
          const value = counts[item.key];
          return (
            <Link key={item.key} href={`/projects/${projectId}/${item.href}`} className="group">
              <Card className="transition-colors group-hover:border-line-strong">
                <CardContent className="flex items-center gap-4 pt-5">
                  <div className="flex size-10 items-center justify-center rounded-lg border border-line bg-elevated text-faint transition-colors group-hover:text-accent">
                    <Icon className="size-4.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-xl text-ink">{value.toLocaleString()}</div>
                    <div className="text-[12px] text-muted">{item.label}</div>
                  </div>
                  <ArrowUpRight className="ml-auto size-4 text-faint transition-colors group-hover:text-accent" />
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Analysis summary</CardTitle>
            <CardDescription>
              Deterministic measurements taken from the live rendered site. AI notes never replace measured evidence.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {job ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            ) : null}

            <dl className="grid gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="text-faint">Project status</dt>
                <dd><StatusBadge status={job?.status ?? project.status} /></dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="text-faint">AI interpretation</dt>
                <dd><StatusBadge status={project.aiStatus} /></dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="text-faint">Created</dt>
                <dd className="text-muted">{formatDate(project.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="text-faint">Last updated</dt>
                <dd className="text-muted">{formatDate(project.updatedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="text-faint">Failed pages</dt>
                <dd className="text-muted">{counts.failed}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2">
                <dt className="text-faint">Crawl limit</dt>
                <dd className="font-mono text-muted">{project.settings.maxPages} pages</dd>
              </div>
            </dl>

            {job?.error ? (
              <div className="rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-3 text-[12.5px] text-danger">
                {job.error}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Open the package</CardTitle>
              <CardDescription>
                Browse generated documentation or create a ZIP bundle of the reconstruction package.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button asChild variant="secondary" className="justify-between">
                <Link href={`/projects/${projectId}/docs`}>
                  Documentation <FileText className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="secondary" className="justify-between">
                <Link href={`/projects/${projectId}/sitemap`}>
                  Sitemap &amp; pages <ArrowUpRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="accent" className="justify-between">
                <Link href={`/projects/${projectId}/export`}>
                  Export centre <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Crawl configuration</CardTitle>
              <CardDescription>Snapshot taken when this analysis started.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12px]">
              {[
                ["Max depth", String(project.settings.maxDepth)],
                ["Concurrency", String(project.settings.concurrency)],
                ["Mobile pass", project.settings.analyzeMobile ? "Yes" : "No"],
                ["Screenshots", project.settings.captureScreenshots ? "Yes" : "No"],
                ["Assets", project.settings.downloadAssets ? "Download" : "Reference"],
                ["Sitemap", project.settings.useSitemap ? "Used" : "Ignored"],
                ["Robots.txt", project.settings.respectRobots ? "Respected" : "Ignored"],
                ["AI notes", project.settings.useAi ? "Requested" : "Disabled"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span className="text-faint">{label}</span>
                  <span className="text-muted">{value}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Danger zone</CardTitle>
              <CardDescription>Deleting removes the database records and every generated file.</CardDescription>
            </CardHeader>
            <CardContent>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button variant="destructive" size="sm" className="w-full">
                    <Trash2 /> Delete project
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Delete “{project.name}”?</DialogTitle>
                    <DialogDescription>
                      This permanently removes the project, page evidence, screenshots, generated package and exports.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="secondary" onClick={() => setOpen(false)} disabled={deleting}>
                      Cancel
                    </Button>
                    <Button variant="destructive" onClick={deleteProject} disabled={deleting}>
                      {deleting ? "Deleting…" : "Delete permanently"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-faint">
        <Clock className="size-3.5" />
        <span>Evidence stored locally under</span>
        <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-muted">
          data/projects/{projectId}
        </code>
        <a
          href={project.url}
          target="_blank"
          rel="noreferrer noopener"
          className="ml-auto inline-flex items-center gap-1 text-muted hover:text-accent"
        >
          Open source site <ExternalLink className="size-3" />
        </a>
      </div>
    </div>
  );
}

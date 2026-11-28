"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Archive,
  CheckCircle2,
  Download,
  FileArchive,
  Loader2,
  Package,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { DocsFile, ExportItem } from "@/types/api";
import { toast } from "sonner";

function formatBytes(value: number | null): string {
  if (!value) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

const PACKAGE_LAYOUT = [
  ["README.md", "Package orientation and recreation summary"],
  ["reports/site-summary.md", "Whole-site findings"],
  ["reports/design-tokens.md", "Measured design system report"],
  ["reports/components.md", "Reusable component patterns"],
  ["reports/interactions.md", "Observed interaction behaviour"],
  ["reports/recreation-prompt.md", "AI-ready build brief"],
  ["tokens/tokens.json", "Machine-readable tokens"],
  ["tokens/sitemap.json", "Discovered URL map"],
  ["tokens/assets.json", "Asset inventory with licence notes"],
  ["pages/*.md", "Per-page reconstruction briefs"],
  ["screenshots/", "Desktop and mobile captures"],
  ["assets/", "Downloaded images, icons, fonts"],
];

export default function ExportPage() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const [exports, setExports] = useState<ExportItem[]>([]);
  const [files, setFiles] = useState<DocsFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [exportData, fileData] = await Promise.all([
        apiRequest<{ exports: ExportItem[] }>(`/api/projects/${projectId}/exports`),
        apiRequest<{ files: DocsFile[] }>(`/api/projects/${projectId}/documents`).catch(() => ({ files: [] })),
      ]);
      setExports(exportData.exports);
      setFiles(fileData.files);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createExport() {
    setCreating(true);
    try {
      await apiRequest(`/api/projects/${projectId}/exports`, { method: "POST", body: "{}" });
      toast.success("ZIP export created");
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function removeExport(id: string) {
    setDeleting(id);
    try {
      await apiRequest(`/api/projects/${projectId}/exports?exportId=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      toast.success("Export deleted");
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  }

  const totalSize = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>ZIP export</CardTitle>
              <CardDescription>
                Bundles the generated documentation, token JSON, page evidence, downloaded assets and screenshots.
              </CardDescription>
            </div>
            <Button variant="accent" size="sm" onClick={createExport} disabled={creating}>
              {creating ? <Loader2 className="animate-spin" /> : <Archive />}
              {creating ? "Building…" : "Create export"}
            </Button>
          </CardHeader>
          <CardContent>
            {error ? (
              <div className="mb-3 rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-[12.5px] text-danger">
                {error}
              </div>
            ) : null}
            {loading && exports.length === 0 ? (
              <div className="h-24 animate-pulse rounded-lg border border-line bg-[#0b0d10]" />
            ) : exports.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line bg-[#0b0d10] px-4 py-8 text-center">
                <FileArchive className="mx-auto size-6 text-faint" />
                <p className="mt-2 text-[12.5px] text-muted">No exports yet.</p>
                <p className="mt-0.5 text-[11.5px] text-faint">
                  Create one after at least one page has been analysed.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line rounded-lg border border-line">
                {exports.map((item) => (
                  <div key={item.id} className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <div className="flex size-8 items-center justify-center rounded border border-line bg-elevated text-faint">
                        <FileArchive className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11.5px] text-ink">
                            sitecraft-{item.id.slice(0, 8)}.zip
                          </span>
                          <StatusBadge status={item.status} />
                        </div>
                        <div className="text-[10.5px] text-faint">
                          {item.createdAt ? new Date(item.createdAt).toLocaleString() : "—"} · {formatBytes(item.fileSize)}
                        </div>
                        {item.error ? <div className="text-[10.5px] text-danger">{item.error}</div> : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button variant="secondary" size="sm" asChild disabled={item.status !== "ready"}>
                        <a href={`/api/projects/${projectId}/exports/${item.id}/download`}>
                          <Download /> Download
                        </a>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-faint hover:text-danger"
                        onClick={() => removeExport(item.id)}
                        disabled={deleting === item.id}
                        aria-label="Delete export"
                      >
                        {deleting === item.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Inside the package</CardTitle>
            <CardDescription>
              {files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalSize)} generated before zip compression.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-line rounded-lg border border-line">
              {PACKAGE_LAYOUT.map(([path, description]) => (
                <div key={path} className="flex flex-col gap-0.5 px-3.5 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <code className="font-mono text-[11.5px] text-accent">{path}</code>
                  <span className="text-[11px] text-faint">{description}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
              The package intentionally separates measured evidence from optional AI interpretation, so a reconstruction
              can be validated against the original captures.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Checklist</CardTitle>
            <CardDescription>What makes an export useful.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {[
              ["Crawl completed or paused with usable pages", "Check the progress log for failures."],
              ["Documentation generated", "Regenerate from the Documentation screen if needed."],
              ["Screenshots captured", "Disable only if the target blocks rendering."],
              ["Asset licences reviewed", "Downloaded media belongs to the original site."],
            ].map(([title, detail]) => (
              <div key={title} className="flex gap-2.5">
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-accent" />
                <div>
                  <div className="text-[12px] text-ink">{title}</div>
                  <div className="text-[11px] text-faint">{detail}</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <Package className="size-4 text-accent" /> Packaging rules
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-[11.5px] leading-relaxed text-muted">
            <p>ZIPs are generated on demand from files already on disk; nothing is uploaded.</p>
            <p>Each export is a point-in-time snapshot. Regenerate after re-analysing the site.</p>
            <p>Deleting an export removes only the ZIP, never the source package.</p>
          </CardContent>
        </Card>

        <div className="flex items-start gap-2 rounded-lg border border-warning/25 bg-warning/5 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-warning">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>
            Do not publish captured assets or screenshots unless you have the rights to do so.
          </span>
        </div>

        <Button variant="secondary" className="w-full" asChild>
          <Link href={`/projects/${projectId}/docs`}>Open documentation viewer</Link>
        </Button>
      </div>
    </div>
  );
}

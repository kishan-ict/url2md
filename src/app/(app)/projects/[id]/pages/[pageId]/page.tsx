"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ExternalLink,
  Images,
  Layers,
  Monitor,
  MousePointerClick,
  Smartphone,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { CopyButton } from "@/components/app/copy-button";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { PageDetailResponse } from "@/types/api";
import type { PageEvidence } from "@/types/evidence";

function fileUrl(projectId: string, path: string, download = false): string {
  return `/api/projects/${projectId}/files?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;
}

function formatBytes(value: number | null): string {
  if (!value) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function OutlineList({ nodes, depth = 0 }: { nodes: PageEvidence["outline"]; depth?: number }) {
  return (
    <div className="space-y-1">
      {nodes.map((node, index) => (
        <div key={`${node.signature}-${index}`}>
          <div
            className="flex flex-wrap items-center gap-2 rounded border border-line/60 bg-[#0b0d10] px-2.5 py-1.5"
            style={{ marginLeft: depth * 14 }}
          >
            <span className="font-mono text-[10.5px] text-accent">{node.tag}</span>
            <span className="truncate text-[11.5px] text-muted">{node.heading || node.textSample || "(no heading)"}</span>
            <span className="ml-auto shrink-0 font-mono text-[10px] text-faint">
              {node.counts.links}L · {node.counts.images}I · {node.counts.buttons}B
            </span>
          </div>
          {node.childSections.length && depth < 2 ? (
            <div className="mt-1">
              <OutlineList nodes={node.childSections} depth={depth + 1} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default function PageDetailPage() {
  const params = useParams<{ id: string; pageId: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const pageId = typeof params.pageId === "string" ? params.pageId : "";
  const [data, setData] = useState<PageDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [tab, setTab] = useState<"structure" | "assets" | "interactions">("structure");

  const load = useCallback(async () => {
    try {
      const result = await apiRequest<PageDetailResponse>(`/api/projects/${projectId}/pages/${pageId}`);
      setData(result);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectId, pageId]);

  useEffect(() => {
    void load();
  }, [load]);

  const snapshot = useMemo(
    () => data?.snapshots.find((item) => item.viewport === viewport) ?? data?.snapshots[0] ?? null,
    [data, viewport],
  );
  const evidence = (snapshot?.evidence ?? null) as PageEvidence | null;

  if (loading && !data) {
    return <div className="h-72 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (!data) {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Page evidence unavailable"
        description={error ?? "This page has no stored evidence."}
        action={
          <Button variant="secondary" asChild>
            <Link href={`/projects/${projectId}/sitemap`}>
              <ArrowLeft /> Back to sitemap
            </Link>
          </Button>
        }
      />
    );
  }

  const page = data.page;
  const responsive = page.responsive;

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1">
          <Link href={`/projects/${projectId}/sitemap`}>
            <ArrowLeft /> Sitemap
          </Link>
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold tracking-tight text-ink">{page.title || page.path}</h2>
              <StatusBadge status={page.status} />
              <Badge variant="outline">{page.category}</Badge>
              {page.httpStatus ? <Badge variant="outline">HTTP {page.httpStatus}</Badge> : null}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="truncate font-mono text-[11.5px] text-faint">{page.url}</span>
              <CopyButton value={page.url} label="" size="icon" className="size-6" />
              <a
                href={page.url}
                target="_blank"
                rel="noreferrer noopener"
                className="text-faint hover:text-accent"
                aria-label="Open live page"
              >
                <ExternalLink className="size-3.5" />
              </a>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1 rounded-md border border-line p-0.5">
            <button
              type="button"
              onClick={() => setViewport("desktop")}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11.5px] ${
                viewport === "desktop" ? "bg-elevated text-ink" : "text-faint hover:text-ink"
              }`}
            >
              <Monitor className="size-3.5" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport("mobile")}
              disabled={!data.snapshots.some((item) => item.viewport === "mobile")}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11.5px] disabled:opacity-40 ${
                viewport === "mobile" ? "bg-elevated text-ink" : "text-faint hover:text-ink"
              }`}
            >
              <Smartphone className="size-3.5" /> Mobile
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Rendered capture</CardTitle>
              <CardDescription>
                {snapshot?.screenshotPath ? `${viewport} full-page screenshot` : "No screenshot stored for this viewport"}
              </CardDescription>
            </div>
            {snapshot?.screenshotPath ? (
              <Button variant="secondary" size="sm" asChild>
                <a href={fileUrl(projectId, snapshot.screenshotPath)} target="_blank" rel="noreferrer noopener">
                  Open full <ExternalLink />
                </a>
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            <div className="max-h-[70vh] overflow-y-auto rounded-lg border border-line bg-[#0a0c0f]">
              {snapshot?.screenshotPath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={fileUrl(projectId, snapshot.screenshotPath)}
                  alt={`${viewport} screenshot of ${page.path}`}
                  className="w-full"
                />
              ) : (
                <div className="flex h-64 items-center justify-center text-faint">
                  <Images className="size-6" />
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Page metadata</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-[12px]">
              {[
                ["Path", page.path],
                ["Depth", String(page.depth)],
                ["Canonical", page.canonicalUrl || "—"],
                ["Duplicate of", page.duplicateOf || "—"],
                ["Analysed", page.analyzedAt ? new Date(page.analyzedAt).toLocaleString() : "—"],
              ].map(([label, value]) => (
                <div key={label} className="flex items-start justify-between gap-4 border-b border-line/60 pb-2 last:border-0 last:pb-0">
                  <span className="shrink-0 text-faint">{label}</span>
                  <span className="min-w-0 break-all text-right font-mono text-[11px] text-muted">{value}</span>
                </div>
              ))}
              {page.description ? (
                <div className="pt-1">
                  <div className="mb-1 text-faint">Meta description</div>
                  <p className="leading-relaxed text-[#c3c9d1]">{page.description}</p>
                </div>
              ) : null}
              {page.error ? (
                <div className="rounded border border-danger/30 bg-danger/10 px-2.5 py-2 text-danger">{page.error}</div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Responsive diff</CardTitle>
              <CardDescription>Desktop 1440×900 compared with mobile 390×844.</CardDescription>
            </CardHeader>
            <CardContent>
              {responsive ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={responsive.overflowDesktop ? "warning" : "success"}>
                      Desktop {responsive.overflowDesktop ? "overflow" : "fits"}
                    </Badge>
                    <Badge variant={responsive.overflowMobile ? "warning" : "success"}>
                      Mobile {responsive.overflowMobile ? "overflow" : "fits"}
                    </Badge>
                    <Badge variant={responsive.navChanged ? "info" : "outline"}>
                      Nav {responsive.navChanged ? "changes" : "stable"}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                    <div className="rounded border border-line bg-[#0b0d10] px-2.5 py-2">
                      <div className="text-faint">Nav links</div>
                      <div className="font-mono text-ink">
                        {responsive.desktopNavLinks} → {responsive.mobileNavLinks}
                      </div>
                    </div>
                    <div className="rounded border border-line bg-[#0b0d10] px-2.5 py-2">
                      <div className="text-faint">Heading size</div>
                      <div className="font-mono text-ink">
                        {responsive.headingSizeDesktop.min}–{responsive.headingSizeDesktop.max}px →{" "}
                        {responsive.headingSizeMobile.min}–{responsive.headingSizeMobile.max}px
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11px] uppercase tracking-wide text-faint">Hidden on mobile</div>
                    {responsive.hiddenOnMobile.length ? (
                      responsive.hiddenOnMobile.slice(0, 8).map((item, index) => (
                        <div key={index} className="rounded border border-line/60 px-2 py-1 text-[11px] text-muted">
                          <span className="font-mono text-accent">{item.tag}</span>{" "}
                          <span className="text-faint">{item.text.slice(0, 80) || item.path}</span>
                        </div>
                      ))
                    ) : (
                      <p className="text-[11.5px] text-faint">No measured elements hidden.</p>
                    )}
                  </div>
                  {responsive.notes.length ? (
                    <ul className="list-disc space-y-1 pl-4 text-[11.5px] text-muted">
                      {responsive.notes.map((note, index) => (
                        <li key={index}>{note}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <p className="text-[12px] text-faint">No mobile pass was captured for this page.</p>
              )}
            </CardContent>
          </Card>

          {snapshot?.aiInterpretation ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-accent" /> AI interpretation
                </CardTitle>
                <CardDescription>Optional local-model notes. Measured evidence above remains authoritative.</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#c3c9d1]">{snapshot.aiInterpretation}</p>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <Card>
        <div className="flex items-center gap-1 border-b border-line px-4 pt-3">
          {(
            [
              ["structure", "Structure", Layers],
              ["assets", `Assets (${data.assets.length})`, Images],
              ["interactions", `Interactions (${data.interactions.length})`, MousePointerClick],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-t border-b-2 px-3 py-2 text-[12px] transition-colors ${
                tab === key
                  ? "border-accent text-ink"
                  : "border-transparent text-faint hover:text-muted"
              }`}
            >
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
        <CardContent className="pt-4">
          {tab === "structure" ? (
            evidence?.outline?.length ? (
              <div className="space-y-3">
                <OutlineList nodes={evidence.outline} />
                {evidence.meta ? (
                  <div className="grid gap-2 text-[11.5px] sm:grid-cols-3">
                    <div className="rounded border border-line bg-[#0b0d10] px-2.5 py-2">
                      <span className="text-faint">Words</span>{" "}
                      <span className="font-mono text-ink">{evidence.meta.wordCount}</span>
                    </div>
                    <div className="rounded border border-line bg-[#0b0d10] px-2.5 py-2">
                      <span className="text-faint">Headings</span>{" "}
                      <span className="font-mono text-ink">{evidence.meta.headingCount}</span>
                    </div>
                    <div className="rounded border border-line bg-[#0b0d10] px-2.5 py-2">
                      <span className="text-faint">Elements</span>{" "}
                      <span className="font-mono text-ink">{evidence.metrics.elementCount}</span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-[12.5px] text-faint">No structural evidence stored.</p>
            )
          ) : null}

          {tab === "assets" ? (
            data.assets.length ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.assets.map((asset) => (
                  <div key={asset.id} className="flex gap-2.5 rounded-lg border border-line bg-[#0b0d10] p-2.5">
                    <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-black/40">
                      {asset.localPath && /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(asset.localPath) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={fileUrl(projectId, asset.localPath)}
                          alt={asset.alt || ""}
                          className="max-h-full max-w-full object-contain"
                          loading="lazy"
                        />
                      ) : (
                        <Images className="size-4 text-faint" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11.5px] text-ink">{asset.alt || asset.url.split("/").pop()}</div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-faint">{asset.type}</div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <StatusBadge status={asset.downloadStatus} />
                        <span className="text-[10px] text-faint">{formatBytes(asset.fileSize)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-faint">No assets recorded for this page.</p>
            )
          ) : null}

          {tab === "interactions" ? (
            data.interactions.length ? (
              <div className="space-y-2">
                {data.interactions.map((interaction) => (
                  <div key={interaction.id} className="rounded-lg border border-line bg-[#0b0d10] px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="accent">{interaction.type}</Badge>
                      {interaction.viewport ? <Badge variant="outline">{interaction.viewport}</Badge> : null}
                      <span className="text-[12.5px] text-ink">{interaction.label || interaction.selector || "Interaction"}</span>
                    </div>
                    {interaction.description ? (
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{interaction.description}</p>
                    ) : null}
                    {interaction.selector ? (
                      <code className="mt-1 block truncate font-mono text-[10.5px] text-faint">{interaction.selector}</code>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-faint">No interactions recorded for this page.</p>
            )
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

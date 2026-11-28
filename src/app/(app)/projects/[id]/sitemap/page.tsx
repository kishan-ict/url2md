"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowUpRight,
  ExternalLink,
  FileSearch,
  Filter,
  ImageOff,
  LayoutList,
  Search,
  Smartphone,
  Monitor,
} from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { useProject } from "@/components/project/project-context";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { PageListItem } from "@/types/api";

function thumbnail(url: string, projectId: string): string {
  return `/api/projects/${projectId}/files?path=${encodeURIComponent(url)}`;
}

export default function SitemapPage() {
  const { projectId, status } = useProject();
  const params = useParams<{ id: string }>();
  const id = typeof params.id === "string" ? params.id : projectId;
  const [pages, setPages] = useState<PageListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [pageStatus, setPageStatus] = useState("all");
  const [view, setView] = useState<"grid" | "list">("grid");

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<{ pages: PageListItem[] }>(`/api/projects/${id}/pages`);
      setPages(data.pages);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // Refresh while the crawl is active so discovered pages appear progressively.
  const active = ["queued", "analyzing", "pausing", "cancelling"].includes(status?.project.status ?? "");
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [active, load]);

  const categories = useMemo(
    () => Array.from(new Set(pages.map((page) => page.category))).sort(),
    [pages],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pages.filter((page) => {
      if (category !== "all" && page.category !== category) return false;
      if (pageStatus !== "all" && page.status !== pageStatus) return false;
      if (!q) return true;
      return `${page.url} ${page.title ?? ""} ${page.path}`.toLowerCase().includes(q);
    });
  }, [pages, query, category, pageStatus]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">Sitemap</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {pages.length} discovered URL{pages.length === 1 ? "" : "s"} · {filtered.length} shown
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input
              aria-label="Search pages"
              placeholder="Search URL or title"
              className="h-8 w-56 pl-8 text-[12.5px]"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Select
            aria-label="Filter by category"
            className="h-8 w-36 text-[12.5px]"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by status"
            className="h-8 w-36 text-[12.5px]"
            value={pageStatus}
            onChange={(event) => setPageStatus(event.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="analyzed">Analysed</option>
            <option value="failed">Failed</option>
            <option value="skipped">Skipped</option>
            <option value="discovered">Discovered</option>
          </Select>
          <div className="flex overflow-hidden rounded-md border border-line">
            <button
              type="button"
              aria-label="Grid view"
              onClick={() => setView("grid")}
              className={`px-2 py-1.5 ${view === "grid" ? "bg-elevated text-ink" : "text-faint hover:text-ink"}`}
            >
              <LayoutList className="size-4" />
            </button>
            <button
              type="button"
              aria-label="List view"
              onClick={() => setView("list")}
              className={`border-l border-line px-2 py-1.5 ${view === "list" ? "bg-elevated text-ink" : "text-faint hover:text-ink"}`}
            >
              <Filter className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      {loading && pages.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl border border-line bg-panel/60" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={FileSearch}
          title={pages.length === 0 ? "No pages discovered yet" : "No pages match the filters"}
          description={
            pages.length === 0
              ? "Pages appear here as the crawler discovers them. If the analysis finished with zero pages, check the progress log."
              : "Adjust the search or filters to see more pages."
          }
          action={
            pages.length > 0 ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                  setPageStatus("all");
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : view === "grid" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((page) => (
            <Link
              key={page.id}
              href={`/projects/${id}/pages/${page.id}`}
              className="group overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-line-strong"
            >
              <div className="relative aspect-[16/10] overflow-hidden border-b border-line bg-[#0a0c0f]">
                {page.screenshots.desktop ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumbnail(page.screenshots.desktop, id)}
                    alt={`Screenshot of ${page.path}`}
                    loading="lazy"
                    className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.015]"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-faint">
                    <ImageOff className="size-5" />
                  </div>
                )}
                <div className="absolute left-2 top-2 flex gap-1">
                  <StatusBadge status={page.status} />
                </div>
                {page.httpStatus ? (
                  <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    {page.httpStatus}
                  </span>
                ) : null}
              </div>
              <div className="p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-ink">{page.title || page.path}</div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-faint">{page.path}</div>
                  </div>
                  <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-faint transition-colors group-hover:text-accent" />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{page.category}</Badge>
                  <Badge variant="outline">depth {page.depth}</Badge>
                  {page.responsive?.hiddenOnMobile.length ? (
                    <Badge variant="info">
                      <Smartphone className="size-3" /> {page.responsive.hiddenOnMobile.length} hidden
                    </Badge>
                  ) : null}
                  {page.responsive?.overflowDesktop ? (
                    <Badge variant="warning">
                      <Monitor className="size-3" /> overflow
                    </Badge>
                  ) : null}
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[12.5px]">
              <thead className="border-b border-line bg-elevated/40 text-[11px] uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Page</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 font-medium">Depth</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">HTTP</th>
                  <th className="px-4 py-2.5 font-medium">Responsive</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((page) => (
                  <tr key={page.id} className="border-b border-line/60 last:border-0 hover:bg-elevated/30">
                    <td className="max-w-[26rem] px-4 py-2.5">
                      <Link href={`/projects/${id}/pages/${page.id}`} className="block min-w-0">
                        <div className="truncate font-medium text-ink hover:text-accent">{page.title || page.path}</div>
                        <div className="truncate font-mono text-[10.5px] text-faint">{page.url}</div>
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted">{page.category}</td>
                    <td className="px-4 py-2.5 font-mono text-muted">{page.depth}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={page.status} /></td>
                    <td className="px-4 py-2.5 font-mono text-muted">{page.httpStatus ?? "—"}</td>
                    <td className="px-4 py-2.5 text-[11px] text-muted">
                      {page.responsive
                        ? `${page.responsive.hiddenOnMobile.length} hidden · ${page.responsive.overflowMobile ? "overflow" : "fits"}`
                        : "—"}

                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <a
                        href={page.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        aria-label="Open live page"
                        className="inline-flex text-faint hover:text-accent"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

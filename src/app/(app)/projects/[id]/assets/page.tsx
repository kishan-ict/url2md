"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Download,
  ExternalLink,
  FileImage,
  FileType2,
  ImageOff,
  Info,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { EmptyState } from "@/components/app/empty-state";
import { StatusBadge } from "@/components/app/status-badge";
import { CopyButton } from "@/components/app/copy-button";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { AssetItem, AssetResponse } from "@/types/api";

function formatBytes(value: number | null): string {
  if (!value) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function isPreviewable(asset: AssetItem): boolean {
  if (!asset.localPath) return false;
  return /\.(png|jpe?g|webp|gif|svg|avif|ico)$/i.test(asset.localPath);
}

function fileUrl(projectId: string, path: string, download = false): string {
  return `/api/projects/${projectId}/files?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;
}

export default function AssetsPage() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<AssetResponse>(`/api/projects/${projectId}/assets`);
      setAssets(data.assets);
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

  const types = useMemo(() => Array.from(new Set(assets.map((asset) => asset.type))).sort(), [assets]);
  const statuses = useMemo(() => Array.from(new Set(assets.map((asset) => asset.downloadStatus))).sort(), [assets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter((asset) => {
      if (type !== "all" && asset.type !== type) return false;
      if (status !== "all" && asset.downloadStatus !== status) return false;
      if (!q) return true;
      return `${asset.url} ${asset.alt ?? ""} ${asset.section ?? ""}`.toLowerCase().includes(q);
    });
  }, [assets, type, status, query]);

  const totals = useMemo(() => {
    const downloaded = assets.filter((asset) => asset.downloadStatus === "downloaded");
    const bytes = downloaded.reduce((sum, asset) => sum + (asset.fileSize ?? 0), 0);
    return { downloaded: downloaded.length, bytes };
  }, [assets]);

  if (loading && assets.length === 0) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (assets.length === 0) {
    return (
      <EmptyState
        icon={FileImage}
        title="No assets recorded"
        description="Assets are discovered from rendered images, background images, icons and fonts. Asset downloads may have been disabled for this run."
        action={
          <Button variant="secondary" asChild>
            <Link href={`/projects/${projectId}/progress`}>View analysis log</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">Assets</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {assets.length} discovered · {totals.downloaded} copied to package · {formatBytes(totals.bytes)} on disk
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input
              aria-label="Search assets"
              placeholder="Search URL or alt text"
              className="h-8 w-52 pl-8 text-[12.5px]"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Select aria-label="Filter asset type" className="h-8 w-32 text-[12.5px]" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="all">All types</option>
            {types.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </Select>
          <Select aria-label="Filter download status" className="h-8 w-36 text-[12.5px]" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            {statuses.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </Select>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      <div className="flex items-start gap-2 rounded-lg border border-line bg-panel/60 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
        <span>
          Downloaded assets are third-party material. Check the original site&apos;s licence before reusing them. Every asset row
          records its source URL and the licence hint found on the page, if any.
        </span>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Info}
          title="No assets match the filters"
          description="Clear the search or filters to see the full asset inventory."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setType("all");
                setStatus("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((asset) => (
            <Card key={asset.id} className="overflow-hidden">
              <div className="flex h-36 items-center justify-center border-b border-line bg-[#0a0c0f] p-3">
                {isPreviewable(asset) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fileUrl(projectId, asset.localPath as string)}
                    alt={asset.alt || "Asset preview"}
                    loading="lazy"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-faint">
                    {asset.type === "font" ? <FileType2 className="size-6" /> : <ImageOff className="size-6" />}
                    <span className="font-mono text-[10px] uppercase">{asset.format || asset.type}</span>
                  </div>
                )}
              </div>
              <CardContent className="space-y-2 pt-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium text-ink">
                      {asset.alt || asset.url.split("/").pop()?.split("?")[0] || "Asset"}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-faint">{asset.url}</div>
                  </div>
                  <CopyButton value={asset.url} size="icon" className="size-7 shrink-0" />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline">{asset.type}</Badge>
                  <StatusBadge status={asset.downloadStatus} />
                  {asset.width && asset.height ? (
                    <span className="font-mono text-[10px] text-faint">{asset.width}×{asset.height}</span>
                  ) : null}
                  <span className="font-mono text-[10px] text-faint">{formatBytes(asset.fileSize)}</span>
                </div>
                {asset.section ? (
                  <div className="truncate text-[10.5px] text-faint">Section: {asset.section}</div>
                ) : null}
                {asset.error ? (
                  <div className="rounded border border-warning/25 bg-warning/5 px-2 py-1 text-[10.5px] text-warning">
                    {asset.error}
                  </div>
                ) : null}
                <div className="flex items-center gap-1.5">
                  {asset.localPath ? (
                    <Button variant="secondary" size="sm" className="h-7 flex-1 text-[11px]" asChild>
                      <a href={fileUrl(projectId, asset.localPath, true)}>
                        <Download /> Download
                      </a>
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="icon" className="size-7" asChild>
                    <a href={asset.url} target="_blank" rel="noreferrer noopener" aria-label="Open original asset">
                      <ExternalLink className="size-3.5" />
                    </a>
                  </Button>
                </div>
                {asset.pageUrl ? (
                  <div className="truncate text-[10px] text-faint">Found on {asset.pageUrl}</div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

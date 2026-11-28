"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Download,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  Loader2,
  RefreshCw,
  ScrollText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { CopyButton } from "@/components/app/copy-button";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { DocsFile } from "@/types/api";
import { toast } from "sonner";

function fileIcon(path: string) {
  if (path.endsWith(".json")) return FileJson;
  if (path.endsWith(".md")) return FileText;
  return FileCode2;
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DocumentationPage() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const [files, setFiles] = useState<DocsFile[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadingFile, setLoadingFile] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    try {
      const data = await apiRequest<{ files: DocsFile[] }>(`/api/projects/${projectId}/documents`);
      setFiles(data.files);
      setError(null);
      if (!selected) {
        const preferred =
          data.files.find((file) => file.path === "README.md") ??
          data.files.find((file) => file.path.endsWith(".md")) ??
          data.files[0];
        if (preferred) setSelected(preferred.path);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [projectId, selected]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setLoadingFile(true);
    apiRequest<{ path: string; content: string }>(
      `/api/projects/${projectId}/documents?path=${encodeURIComponent(selected)}`,
    )
      .then((data) => {
        if (!cancelled) setContent(data.content);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, selected]);

  async function generate() {
    setGenerating(true);
    try {
      await apiRequest(`/api/projects/${projectId}/documents`, { method: "POST", body: "{}" });
      toast.success("Reconstruction package generated");
      await loadFiles();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setGenerating(false);
    }
  }

  const grouped = useMemo(() => {
    const map = new Map<string, DocsFile[]>();
    for (const file of files) {
      const folder = file.path.includes("/") ? file.path.split("/")[0] : "";
      const list = map.get(folder) ?? [];
      list.push(file);
      map.set(folder, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [files]);

  const isMarkdown = selected?.endsWith(".md") ?? false;
  const isJson = selected?.endsWith(".json") ?? false;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">Documentation</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {files.length} generated file{files.length === 1 ? "" : "s"} in the <code className="font-mono text-[11px]">website-analysis</code> package.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={generate} disabled={generating}>
            {generating ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            {generating ? "Generating…" : files.length ? "Regenerate package" : "Generate package"}
          </Button>
          {selected ? (
            <Button variant="outline" size="sm" asChild>
              <a href={`/api/projects/${projectId}/files?path=${encodeURIComponent(selected)}&download=1`}>
                <Download /> Download file
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      {loading && files.length === 0 ? (
        <div className="h-72 animate-pulse rounded-xl border border-line bg-panel/60" />
      ) : files.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No package generated yet"
          description="The documentation generator turns measured evidence into Markdown reports, JSON token files and a recreation prompt. It runs automatically when a crawl finishes, or you can generate it now."
          action={
            <Button variant="accent" onClick={generate} disabled={generating}>
              {generating ? <Loader2 className="animate-spin" /> : <FileText />}
              Generate documentation
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
          <aside className="self-start rounded-xl border border-line bg-panel p-2 lg:sticky lg:top-4">
            <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
              {grouped.map(([folder, group]) => (
                <div key={folder || "root"}>
                  <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] uppercase tracking-wide text-faint">
                    <Folder className="size-3" />
                    {folder || "package root"}
                  </div>
                  <div className="space-y-0.5">
                    {group.map((file) => {
                      const Icon = fileIcon(file.path);
                      return (
                        <button
                          key={file.path}
                          type="button"
                          onClick={() => setSelected(file.path)}
                          className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                            selected === file.path
                              ? "bg-elevated text-ink"
                              : "text-muted hover:bg-elevated/60 hover:text-ink"
                          }`}
                        >
                          <Icon className={`size-3.5 shrink-0 ${selected === file.path ? "text-accent" : "text-faint"}`} />
                          <span className="min-w-0 flex-1 truncate">{file.path.split("/").pop()}</span>
                          <span className="shrink-0 font-mono text-[9.5px] text-faint">{formatBytes(file.size)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>

          <div className="min-w-0 rounded-xl border border-line bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <code className="min-w-0 truncate font-mono text-[11.5px] text-muted">{selected}</code>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-faint">
                  {files.find((file) => file.path === selected)?.modified
                    ? new Date(files.find((file) => file.path === selected)!.modified).toLocaleString()
                    : ""}
                </span>
                {content ? <CopyButton value={content} label="Copy" /> : null}
              </div>
            </div>
            <div className="max-h-[75vh] overflow-auto p-5">
              {loadingFile ? (
                <div className="flex items-center gap-2 text-[12.5px] text-muted">
                  <Loader2 className="size-4 animate-spin" /> Loading…
                </div>
              ) : isMarkdown ? (
                <article className="prose-doc">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
                </article>
              ) : isJson ? (
                <pre className="font-mono text-[11px] leading-relaxed text-[#c3c9d1]">
                  <code>{content}</code>
                </pre>
              ) : (
                <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#c3c9d1]">
                  <code>{content}</code>
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      <p className="px-1 text-[11px] text-faint">
        Need a portable bundle?{" "}
        <Link href={`/projects/${projectId}/export`} className="text-accent hover:underline">
          Create a ZIP export
        </Link>
        .
      </p>
    </div>
  );
}

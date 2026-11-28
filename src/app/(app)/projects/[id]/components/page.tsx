"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Code2, Copy, FileCode2, Layers } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { CopyButton } from "@/components/app/copy-button";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { ComponentItem, ComponentResponse } from "@/types/api";

function typeLabel(type: string): string {
  return type.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ComponentsPage() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const [components, setComponents] = useState<ComponentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<ComponentResponse>(`/api/projects/${projectId}/components`);
      setComponents(data.components);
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

  const types = useMemo(
    () => Array.from(new Set(components.map((component) => component.type))).sort(),
    [components],
  );

  const filtered = useMemo(
    () => (type === "all" ? components : components.filter((component) => component.type === type)),
    [components, type],
  );

  if (loading && components.length === 0) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (components.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title="No reusable components detected"
        description="Components are aggregated from recurring measured patterns. Sites with mostly bespoke markup may produce few signatures."
        action={
          <Button variant="secondary" asChild>
            <Link href={`/projects/${projectId}/design-system`}>Browse design tokens</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">Components</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {components.length} recurring pattern{components.length === 1 ? "" : "s"} across {type === "all" ? "the whole site" : `“${typeLabel(type)}”`}.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setType("all")}
            className={`rounded-full border px-2.5 py-1 text-[11px] ${
              type === "all" ? "border-accent/40 bg-accent-soft text-accent" : "border-line text-muted hover:text-ink"
            }`}
          >
            All ({components.length})
          </button>
          {types.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setType(item)}
              className={`rounded-full border px-2.5 py-1 text-[11px] ${
                type === item ? "border-accent/40 bg-accent-soft text-accent" : "border-line text-muted hover:text-ink"
              }`}
            >
              {typeLabel(item)} ({components.filter((component) => component.type === item).length})
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      <div className="space-y-3">
        {filtered.map((component) => {
          const open = expanded === component.id;
          return (
            <Card key={component.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CardTitle className="truncate">{component.name}</CardTitle>
                    <Badge variant="accent">{typeLabel(component.type)}</Badge>
                    <Badge variant={component.source === "measured" ? "outline" : "info"}>{component.source}</Badge>
                  </div>
                  <CardDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
                    <span>{component.occurrences} occurrences</span>
                    <span>{component.pageCount} pages</span>
                    <span className="truncate text-faint">{component.signature}</span>
                  </CardDescription>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setExpanded(open ? null : component.id)}>
                  <Code2 /> {open ? "Hide" : "Inspect"}
                  <ChevronDown className={`transition-transform ${open ? "rotate-180" : ""}`} />
                </Button>
              </CardHeader>
              <CardContent className={open ? "space-y-3" : "pt-0"}>
                {component.selectorSample ? (
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded border border-line bg-[#0b0d10] px-2.5 py-1.5 font-mono text-[11px] text-accent">
                      {component.selectorSample}
                    </code>
                    <CopyButton value={component.selectorSample} size="icon" className="size-7" />
                  </div>
                ) : null}

                {component.interpretation ? (
                  <div className="rounded-lg border border-accent/20 bg-accent-soft/30 px-3 py-2 text-[12px] leading-relaxed text-[#c3c9d1]">
                    {component.interpretation}
                  </div>
                ) : null}

                {open ? (
                  <>
                    {component.htmlSample ? (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11px] uppercase tracking-wide text-faint">HTML sample</span>
                          <CopyButton value={component.htmlSample} label="Copy HTML" />
                        </div>
                        <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-[#08090b] p-3 font-mono text-[11px] leading-relaxed text-[#c3c9d1]">
                          <code>{component.htmlSample}</code>
                        </pre>
                      </div>
                    ) : null}

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] uppercase tracking-wide text-faint">Measured styles</span>
                        {component.styles ? (
                          <CopyButton value={JSON.stringify(component.styles, null, 2)} label="Copy JSON" />
                        ) : null}
                      </div>
                      <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-[#08090b] p-3 font-mono text-[11px] leading-relaxed text-[#c3c9d1]">
                        <code>{JSON.stringify(component.styles ?? {}, null, 2)}</code>
                      </pre>
                    </div>
                  </>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="flex items-center gap-1.5 px-1 text-[11px] text-faint">
        <FileCode2 className="size-3" />
        Component signatures are deterministic: identical structure and measured style produce one entry.
      </p>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ChevronDown, MousePointerClick, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/app/empty-state";
import { CopyButton } from "@/components/app/copy-button";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { InteractionItem, InteractionResponse } from "@/types/api";

const TYPE_LABELS: Record<string, string> = {
  hover: "Hover state",
  focus: "Focus state",
  "mobile-toggle": "Mobile menu",
  accordion: "Accordion",
  tabs: "Tabs",
  carousel: "Carousel",
  modal: "Modal / dialog",
  dropdown: "Dropdown",
  "sticky-header": "Sticky header",
  "scroll-reveal": "Scroll reveal",
  form: "Form",
  "smooth-scroll": "Smooth scroll",
};

export default function InteractionsPage() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const [interactions, setInteractions] = useState<InteractionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<InteractionResponse>(`/api/projects/${projectId}/interactions`);
      setInteractions(data.interactions);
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
    () => Array.from(new Set(interactions.map((item) => item.type))).sort(),
    [interactions],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return interactions.filter((item) => {
      if (type !== "all" && item.type !== type) return false;
      if (!q) return true;
      return `${item.label ?? ""} ${item.selector ?? ""} ${item.description ?? ""} ${item.pageUrl ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [interactions, type, query]);

  if (loading && interactions.length === 0) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (interactions.length === 0) {
    return (
      <EmptyState
        icon={MousePointerClick}
        title="No interactions measured"
        description="Interactions are inferred from measurable behaviour such as sticky headers, mobile toggles, accordions, hovers and focus states."
        action={
          <Button variant="secondary" asChild>
            <Link href={`/projects/${projectId}/components`}>Browse components</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">Interactions</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">
            {interactions.length} observed behaviour{interactions.length === 1 ? "" : "s"} across the analysed pages.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Search interactions"
            placeholder="Search label or selector"
            className="h-8 w-52 text-[12.5px]"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setType("all")}
              className={`rounded-full border px-2.5 py-1 text-[11px] ${
                type === "all" ? "border-accent/40 bg-accent-soft text-accent" : "border-line text-muted hover:text-ink"
              }`}
            >
              All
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
                {TYPE_LABELS[item] ?? item}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          icon={MousePointerClick}
          title="No interactions match"
          description="Try a different type or clear the search."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery("");
                setType("all");
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const open = expanded === item.id;
            return (
              <Card key={item.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="accent">{TYPE_LABELS[item.type] ?? item.type}</Badge>
                      {item.viewport ? <Badge variant="outline">{item.viewport}</Badge> : null}
                      <CardTitle className="truncate text-[13.5px]">
                        {item.label || item.selector || "Observed interaction"}
                      </CardTitle>
                    </div>
                    {item.description ? (
                      <CardDescription className="mt-1">{item.description}</CardDescription>
                    ) : null}
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setExpanded(open ? null : item.id)}>
                    Evidence <ChevronDown className={`transition-transform ${open ? "rotate-180" : ""}`} />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2">
                  {item.selector ? (
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded border border-line bg-[#0b0d10] px-2.5 py-1.5 font-mono text-[11px] text-accent">
                        {item.selector}
                      </code>
                      <CopyButton value={item.selector} size="icon" className="size-7" />
                    </div>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
                    {item.pageUrl ? (
                      <a
                        href={item.pageUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="truncate hover:text-accent"
                      >
                        {item.pageTitle || item.pageUrl}
                      </a>
                    ) : null}
                  </div>
                  {open ? (
                    <pre className="max-h-56 overflow-auto rounded-lg border border-line bg-[#08090b] p-3 font-mono text-[11px] leading-relaxed text-[#c3c9d1]">
                      <code>{JSON.stringify(item.evidence ?? {}, null, 2)}</code>
                    </pre>

                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <p className="flex items-center gap-1.5 px-1 text-[11px] text-faint">
        <Sparkles className="size-3" />
        These are observed or inferred hints, not a guarantee of runtime JavaScript behaviour.
      </p>
    </div>
  );
}

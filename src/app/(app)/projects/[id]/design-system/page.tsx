"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Droplets, Palette, Ruler, Sparkles, Type } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { CopyButton } from "@/components/app/copy-button";
import { apiRequest, errorMessage } from "@/lib/client-api";
import type { TokenItem, TokenResponse } from "@/types/api";

const CATEGORY_META: Record<string, { label: string; icon: typeof Palette; description: string }> = {
  color: { label: "Colours", icon: Droplets, description: "Measured palette plus inferred roles from rendered usage." },
  font: { label: "Typography", icon: Type, description: "Families, sizes, weights, line heights and tracking." },
  spacing: { label: "Spacing", icon: Ruler, description: "Most common padding and margin values." },
  layout: { label: "Layout", icon: Ruler, description: "Gaps and container widths." },
  radius: { label: "Radii", icon: Palette, description: "Border radius values in use." },
  shadow: { label: "Shadows", icon: Palette, description: "Box shadows applied to measured elements." },
  border: { label: "Borders", icon: Palette, description: "Border shorthand values." },
  gradient: { label: "Gradients", icon: Sparkles, description: "Background image gradients." },
  button: { label: "Buttons", icon: Sparkles, description: "Recurring button treatments with rendered samples." },
  card: { label: "Cards", icon: Palette, description: "Recurring card surfaces and borders." },
  "css-variable": { label: "CSS variables", icon: Palette, description: "Custom properties declared on the page." },
};

const CATEGORY_ORDER = [
  "color",
  "font",
  "spacing",
  "layout",
  "radius",
  "shadow",
  "border",
  "gradient",
  "button",
  "card",
  "css-variable",
];

function isColor(value: string): boolean {
  return /^(#|rgb|hsl|oklch|lab|lch|color\()/i.test(value.trim());
}

function cssName(category: string, name: string): string {
  const prefix: Record<string, string> = {
    color: "color",
    font: "font",
    spacing: "space",
    layout: "layout",
    radius: "radius",
    shadow: "shadow",
    border: "border",
    gradient: "gradient",
    button: "button",
    card: "card",
    "css-variable": "",
  };
  return prefix[category] ? `--${prefix[category]}-${name}` : `--${name}`;
}

export default function DesignSystemPage() {
  const params = useParams<{ id: string }>();
  const projectId = typeof params.id === "string" ? params.id : "";
  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState("color");

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<TokenResponse>(`/api/projects/${projectId}/tokens`);
      setTokens(data.tokens);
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

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const token of tokens) map.set(token.category, (map.get(token.category) ?? 0) + 1);
    return map;
  }, [tokens]);

  const active = useMemo(
    () => tokens.filter((token) => token.category === category),
    [tokens, category],
  );

  const cssBlock = useMemo(() => {
    const lines = tokens
      .filter((token) => token.category !== "css-variable")
      .map((token) => `  ${cssName(token.category, token.name)}: ${token.value};`);
    return `:root {\n${lines.join("\n")}\n}`;
  }, [tokens]);

  if (loading && tokens.length === 0) {
    return <div className="h-64 animate-pulse rounded-xl border border-line bg-panel/60" />;
  }

  if (tokens.length === 0) {
    return (
      <EmptyState
        icon={Palette}
        title="No design tokens yet"
        description="Tokens are aggregated after pages have been analysed. Check the progress log if the analysis produced no pages."
        action={
          <Button variant="secondary" asChild>
            <Link href={`/projects/${projectId}/progress`}>View progress</Link>
          </Button>
        }
      />
    );
  }

  const meta = CATEGORY_META[category] ?? { label: category, icon: Palette, description: "" };
  const Icon = meta.icon;

  return (
    <div className="grid gap-6 xl:grid-cols-[13rem_1fr]">
      <aside className="space-y-1 self-start rounded-xl border border-line bg-panel p-2 xl:sticky xl:top-4">
        {CATEGORY_ORDER.filter((key) => counts.has(key)).map((key) => {
          const item = CATEGORY_META[key];
          const ItemIcon = item?.icon ?? Palette;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12.5px] transition-colors ${
                category === key ? "bg-elevated text-ink" : "text-muted hover:bg-elevated/60 hover:text-ink"
              }`}
            >
              <ItemIcon className={`size-3.5 ${category === key ? "text-accent" : "text-faint"}`} />
              <span className="flex-1">{item?.label ?? key}</span>
              <span className="font-mono text-[10px] text-faint">{counts.get(key)}</span>
            </button>
          );
        })}
        <div className="mt-2 border-t border-line pt-2">
          <CopyButton value={cssBlock} label="Copy as CSS" className="w-full" />
        </div>
      </aside>

      <div className="min-w-0 space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-ink">
            <Icon className="size-4 text-accent" /> {meta.label}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-muted">{meta.description}</p>
        </div>

        {error ? (
          <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">{error}</div>
        ) : null}

        {category === "color" ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((token) => (
              <Card key={token.id}>
                <CardContent className="flex items-center gap-3 pt-4">
                  <div
                    className="size-11 shrink-0 rounded-lg border border-line-strong"
                    style={{ background: isColor(token.value) ? token.value : "transparent" }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] font-medium text-ink">{token.name}</span>
                      <Badge variant={token.source === "measured" ? "outline" : "accent"}>{token.source}</Badge>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-muted">{token.value}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-faint">{token.count} uses</div>
                  </div>
                  <CopyButton value={token.value} size="icon" className="size-7" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}

        {category === "font" ? (
          <div className="space-y-2.5">
            {active.map((token) => (
              <Card key={token.id}>
                <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-medium text-ink">{token.name}</span>
                      <Badge variant={token.source === "measured" ? "outline" : "accent"}>{token.source}</Badge>
                    </div>
                    <div
                      className="mt-1 truncate text-ink"
                      style={
                        token.name.includes("family")
                          ? { fontFamily: token.value, fontSize: 20 }
                          : token.name.includes("weight")
                            ? { fontWeight: token.value, fontSize: 18 }
                            : { fontSize: token.value, lineHeight: 1.25 }
                      }
                    >
                      The quick brown fox
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-muted">{token.value}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-[10px] text-faint">{token.count} uses</span>
                    <CopyButton value={token.value} size="icon" className="size-7" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}

        {["spacing", "layout", "radius", "shadow", "border", "gradient"].includes(category) ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((token) => (
              <Card key={token.id}>
                <CardContent className="pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-ink">{token.name}</span>
                    <CopyButton value={token.value} size="icon" className="size-7" />
                  </div>
                  <div className="mt-1 break-all font-mono text-[11px] text-muted">{token.value}</div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <Badge variant={token.source === "measured" ? "outline" : "accent"}>{token.source}</Badge>
                    <span className="font-mono text-[10px] text-faint">{token.count} uses</span>
                  </div>
                  {category === "radius" ? (
                    <div
                      className="mt-3 h-12 border border-line-strong bg-elevated"
                      style={{ borderRadius: token.value }}
                    />
                  ) : null}
                  {category === "shadow" ? (
                    <div className="mt-3 flex h-12 items-center justify-center rounded border border-line bg-[#0b0d10]">
                      <div className="size-8 rounded bg-elevated" style={{ boxShadow: token.value }} />
                    </div>
                  ) : null}
                  {category === "gradient" ? (
                    <div className="mt-3 h-12 rounded border border-line" style={{ background: token.value }} />
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : null}

        {category === "button" || category === "card" ? (
          <div className="space-y-3">
            {active.map((token) => {
              const evidence = token.evidence as { style?: Record<string, string> } | null;
              const style = evidence?.style ?? {};
              const label = token.value;
              return (
                <Card key={token.id}>
                  <CardHeader className="flex flex-row items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-[13px]">{token.name}</CardTitle>
                      <CardDescription className="font-mono text-[11px]">{label}</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{token.count} uses</Badge>
                      <CopyButton value={JSON.stringify(style, null, 2)} label="Copy styles" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center justify-center rounded-lg border border-line bg-[#0b0d10] px-6 py-8">
                      {category === "button" ? (
                        <span
                          className="inline-flex items-center"
                          style={{
                            background: style.backgroundColor,
                            color: style.color,
                            borderRadius: style.borderRadius,
                            padding: style.padding,
                            fontFamily: style.fontFamily,
                            fontSize: style.fontSize,
                            fontWeight: style.fontWeight,
                            border: style.border,
                            boxShadow: style.boxShadow,
                          }}
                        >
                          {style.textSample || "Button"}
                        </span>
                      ) : (
                        <div
                          className="w-full max-w-xs p-5"
                          style={{
                            background: style.backgroundColor,
                            borderRadius: style.borderRadius,
                            border: style.border,
                            boxShadow: style.boxShadow,
                            padding: style.padding,
                          }}
                        >
                          <div className="text-[13px] font-medium text-ink">Card surface</div>
                          <div className="mt-1 text-[11.5px] text-muted">Measured border, radius and shadow.</div>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : null}

        {category === "css-variable" ? (
          <Card className="overflow-hidden">
            <div className="divide-y divide-line">
              {active.map((token) => (
                <div key={token.id} className="flex items-center gap-3 px-4 py-2.5">
                  <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-accent">{token.name}</code>
                  <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted">{token.value}</code>
                  <span className="font-mono text-[10px] text-faint">{token.count}</span>
                  <CopyButton value={`${token.name}: ${token.value};`} size="icon" className="size-7" />
                </div>
              ))}
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

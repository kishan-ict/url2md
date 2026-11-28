"use client";

import { useMemo, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Globe,
  Loader2,
  Search,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup, FieldHint, Input, Label, Textarea } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { Badge } from "@/components/ui/badge";
import { apiRequest, errorMessage } from "@/lib/client-api";
import { defaultCrawlOptions, type CrawlOptions } from "@/lib/analysis-options";
import type { ProjectSummary, WebsiteCheckResponse } from "@/types/api";
import { toast } from "sonner";

const PRESETS = [
  { id: "quick", label: "Quick scan", pages: 5, depth: 2, description: "Homepage plus a few key pages." },
  { id: "standard", label: "Standard", pages: 25, depth: 3, description: "Balanced coverage for most sites." },
  { id: "deep", label: "Deep crawl", pages: 100, depth: 4, description: "Large sites; takes longer." },
] as const;

function linesToArray(value: string): string[] {
  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}

export default function NewAnalysisPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-6 p-10 text-center text-sm text-muted">Loading…</div>
      }
    >
      <NewAnalysisForm />
    </Suspense>
  );
}

function NewAnalysisForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialUrl = useMemo(() => {
    const fromQuery = new URLSearchParams(searchParams.toString()).get("url");
    if (fromQuery) return fromQuery;
    if (typeof window === "undefined") return "";
    const fromWindow = new URLSearchParams(window.location.search).get("url");
    return fromWindow ?? "";
  }, [searchParams]);
  const [url, setUrl] = useState(initialUrl);
  const [name, setName] = useState("");
  const [options, setOptions] = useState<CrawlOptions>(defaultCrawlOptions);
  const [includeText, setIncludeText] = useState("");
  const [excludeText, setExcludeText] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const [preset, setPreset] = useState<string>("standard");
  const [check, setCheck] = useState<WebsiteCheckResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const includePatterns = useMemo(() => linesToArray(includeText), [includeText]);
  const excludePatterns = useMemo(() => linesToArray(excludeText), [excludeText]);

  function update<K extends keyof CrawlOptions>(key: K, value: CrawlOptions[K]) {
    setOptions((current) => ({ ...current, [key]: value }));
  }

  function applyPreset(id: string) {
    const next = PRESETS.find((item) => item.id === id);
    if (!next) return;
    setPreset(id);
    setOptions((current) => ({ ...current, maxPages: next.pages, maxDepth: next.depth }));
  }

  async function verify() {
    if (!url.trim()) {
      toast.error("Enter a URL first");
      return;
    }
    setChecking(true);
    setCheck(null);
    setError(null);
    try {
      const result = await apiRequest<WebsiteCheckResponse>("/api/check-url", {
        method: "POST",
        body: JSON.stringify({ url }),
      });
      setCheck(result);
      if (result.ok) toast.success(`Reachable — HTTP ${result.status ?? 200}`);
      else toast.error(result.error ?? "The site could not be verified");
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast.error(message);
    } finally {
      setChecking(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiRequest<{ project: ProjectSummary; jobId: string }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          url,
          name: name.trim() || undefined,
          options: {
            ...options,
            includePatterns,
            excludePatterns,
          },
        }),
      });
      toast.success("Analysis started");
      router.push(`/projects/${result.project.id}/progress`);
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast.error(message);
      setSubmitting(false);
    }
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-6 p-10 text-center text-sm text-muted">Loading…</div>
      }
    >
      <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/dashboard">
            <ArrowLeft /> Dashboard
          </Link>
        </Button>
        <h1 className="text-xl font-semibold tracking-tight text-ink">New website analysis</h1>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">
          Only publicly accessible pages are crawled. Authentication, paywalls and anti-bot protections are never bypassed.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle>Target website</CardTitle>
            <CardDescription>Enter the public URL to analyse. The final redirected URL is used as the site origin.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldGroup>
              <div>
                <Label htmlFor="url">Website URL</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="url"
                    name="url"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    placeholder="https://example.com"
                    value={url}
                    onChange={(event) => {
                      setUrl(event.target.value);
                      setCheck(null);
                    }}
                    required
                    className="sm:flex-1"
                  />
                  <Button type="button" variant="secondary" onClick={verify} disabled={checking}>
                    {checking ? <Loader2 className="animate-spin" /> : <Search />}
                    {checking ? "Checking…" : "Verify site"}
                  </Button>
                </div>
                <FieldHint>
                  Private IP ranges, localhost, link-local and cloud metadata endpoints are blocked by default.
                </FieldHint>
              </div>

              <div>
                <Label htmlFor="name">Project name <span className="font-normal text-faint">(optional)</span></Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="Defaults to the hostname"
                  maxLength={120}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            </FieldGroup>

            {check ? (
              <div
                className={`rounded-lg border px-3.5 py-3 text-[12.5px] ${
                  check.ok
                    ? "border-success/25 bg-success/5 text-[#c3c9d1]"
                    : "border-warning/30 bg-warning/5 text-[#c3c9d1]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {check.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                  ) : (
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">
                        {check.title || (check.ok ? "Site reachable" : "Could not verify site")}
                      </span>
                      {check.status ? <Badge variant={check.ok ? "success" : "warning"}>HTTP {check.status}</Badge> : null}
                      <span className="font-mono text-[11px] text-faint">{check.responseTimeMs} ms</span>
                    </div>
                    {check.description ? <p className="leading-relaxed text-muted">{check.description}</p> : null}
                    {check.error ? <p className="text-warning">{check.error}</p> : null}
                    <p className="truncate font-mono text-[11px] text-faint">{check.normalizedUrl || check.finalUrl}</p>
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Crawl scope</CardTitle>
            <CardDescription>Choose a preset, then tune the limits if needed.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              {PRESETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
                  className={`rounded-lg border px-3.5 py-3 text-left transition-colors ${
                    preset === item.id
                      ? "border-accent/40 bg-accent-soft/60"
                      : "border-line bg-[#0b0d10] hover:border-line-strong"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-ink">{item.label}</span>
                    <span className="font-mono text-[10.5px] text-faint">{item.pages}p</span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{item.description}</p>
                </button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="maxPages">Max pages</Label>
                <Input
                  id="maxPages"
                  type="number"
                  min={1}
                  max={200}
                  value={options.maxPages}
                  onChange={(event) => {
                    setPreset("custom");
                    update("maxPages", Number(event.target.value));
                  }}
                />
              </div>
              <div>
                <Label htmlFor="maxDepth">Max depth</Label>
                <Input
                  id="maxDepth"
                  type="number"
                  min={0}
                  max={6}
                  value={options.maxDepth}
                  onChange={(event) => {
                    setPreset("custom");
                    update("maxDepth", Number(event.target.value));
                  }}
                />
              </div>
              <div>
                <Label htmlFor="concurrency">Concurrency</Label>
                <Input
                  id="concurrency"
                  type="number"
                  min={1}
                  max={3}
                  value={options.concurrency}
                  onChange={(event) => update("concurrency", Number(event.target.value))}
                />
              </div>
              <div>
                <Label htmlFor="requestDelay">Delay (ms)</Label>
                <Input
                  id="requestDelay"
                  type="number"
                  min={0}
                  max={10000}
                  step={50}
                  value={options.requestDelayMs}
                  onChange={(event) => update("requestDelayMs", Number(event.target.value))}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="include">Include URL patterns <span className="font-normal text-faint">(substring or glob)</span></Label>
                <Textarea
                  id="include"
                  rows={3}
                  placeholder={"blog\n/docs/*"}
                  value={includeText}
                  onChange={(event) => setIncludeText(event.target.value)}
                />
                <FieldHint>If provided, only matching URLs are crawled. One per line.</FieldHint>
              </div>
              <div>
                <Label htmlFor="exclude">Exclude URL patterns</Label>
                <Textarea
                  id="exclude"
                  rows={3}
                  placeholder={"*/privacy*\n*/login*"}
                  value={excludeText}
                  onChange={(event) => setExcludeText(event.target.value)}
                />
                <FieldHint>Matching URLs are skipped. One per line.</FieldHint>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Evidence collection</CardTitle>
            <CardDescription>All measurements come from a real browser rendering each page.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2">
            <Toggle
              label="Mobile viewport pass"
              description="Render every page at 390×844 and diff responsive behaviour."
              checked={options.analyzeMobile}
              onChange={(value) => update("analyzeMobile", value)}
            />
            <Toggle
              label="Screenshots"
              description="Full-page desktop and mobile PNG captures."
              checked={options.captureScreenshots}
              onChange={(value) => update("captureScreenshots", value)}
            />
            <Toggle
              label="Download assets"
              description="Copy images, fonts and icons into the package (subject to budgets)."
              checked={options.downloadAssets}
              onChange={(value) => update("downloadAssets", value)}
            />
            <Toggle
              label="Use sitemap"
              description="Seed the queue from sitemap.xml and sitemap indexes."
              checked={options.useSitemap}
              onChange={(value) => update("useSitemap", value)}
            />
            <Toggle
              label="Respect robots.txt"
              description="Honour disallow rules and crawl-delay. Strongly recommended."
              checked={options.respectRobots}
              onChange={(value) => update("respectRobots", value)}
            />
            <Toggle
              label="Same origin only"
              description="Do not follow links to other domains."
              checked={options.sameOriginOnly}
              onChange={(value) => update("sameOriginOnly", value)}
            />
            <Toggle
              label="Local AI interpretation"
              description="Optionally interpret measured evidence with a local Ollama model."
              checked={options.useAi}
              onChange={(value) => update("useAi", value)}
            />
            <div className="rounded-lg border border-line bg-[#0b0d10] px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                <Sparkles className="size-3.5 text-accent" /> AI is optional
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-faint">
                If Ollama is unavailable, the analysis still completes with measured evidence only.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <button
            type="button"
            onClick={() => setAdvanced((value) => !value)}
            className="flex w-full items-center justify-between px-5 py-4 text-left"
          >
            <span>
              <span className="block text-[14px] font-semibold text-ink">Advanced limits</span>
              <span className="mt-0.5 block text-[12px] text-muted">
                Timeouts, asset budgets and screenshot height.
              </span>
            </span>
            <ChevronDown className={`size-4 text-faint transition-transform ${advanced ? "rotate-180" : ""}`} />
          </button>
          {advanced ? (
            <CardContent className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="navigationTimeout">Navigation timeout (ms)</Label>
                <Input
                  id="navigationTimeout"
                  type="number"
                  min={5000}
                  max={90000}
                  step={1000}
                  value={options.navigationTimeoutMs}
                  onChange={(event) => update("navigationTimeoutMs", Number(event.target.value))}
                />
              </div>
              <div>
                <Label htmlFor="maxScreenshotHeight">Max screenshot height (px)</Label>
                <Input
                  id="maxScreenshotHeight"
                  type="number"
                  min={1200}
                  max={20000}
                  step={200}
                  value={options.maxScreenshotHeight}
                  onChange={(event) => update("maxScreenshotHeight", Number(event.target.value))}
                />
              </div>
              <div>
                <Label htmlFor="maxAssetBytes">Max single asset (MB)</Label>
                <Input
                  id="maxAssetBytes"
                  type="number"
                  min={1}
                  max={64}
                  value={Math.round(options.maxAssetBytes / (1024 * 1024))}
                  onChange={(event) =>
                    update("maxAssetBytes", Math.max(1, Number(event.target.value)) * 1024 * 1024)
                  }
                />
              </div>
              <div>
                <Label htmlFor="maxTotalAssetBytes">Total asset budget (MB)</Label>
                <Input
                  id="maxTotalAssetBytes"
                  type="number"
                  min={1}
                  max={1024}
                  value={Math.round(options.maxTotalAssetBytes / (1024 * 1024))}
                  onChange={(event) =>
                    update("maxTotalAssetBytes", Math.max(1, Number(event.target.value)) * 1024 * 1024)
                  }
                />
              </div>
            </CardContent>
          ) : null}
        </Card>

        {error ? (
          <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-[13px] text-danger">
            {error}
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-1.5 text-[11.5px] text-faint">
            <Globe className="size-3.5" />
            One analysis runs at a time in this local instance.
          </p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" asChild>
              <Link href="/dashboard">Cancel</Link>
            </Button>
            <Button type="submit" variant="accent" disabled={submitting || !url.trim()}>
              {submitting ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {submitting ? "Starting…" : "Start analysis"}
            </Button>
          </div>
        </div>
      </form>
    </div>
    </Suspense>
  );
}

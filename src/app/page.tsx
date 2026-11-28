import Link from "next/link";
import {
  ArrowRight,
  Braces,
  Boxes,
  Camera,
  FileArchive,
  Fingerprint,
  Globe2,
  Layers3,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Type,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UrlStartForm } from "@/components/landing/url-form";

const capabilities = [
  {
    icon: Globe2,
    title: "Whole-site discovery",
    body: "Sitemap indexes, robots.txt and rendered internal links feed a depth-limited, deduplicated crawl queue.",
  },
  {
    icon: Fingerprint,
    title: "Measured, not guessed",
    body: "Computed CSS, element geometry, fonts, colours and repeated values are sampled from live Chromium renders.",
  },
  {
    icon: Camera,
    title: "Desktop and mobile evidence",
    body: "Full-page captures at 1440×900 and 390×844, with typography, navigation, grid and overflow diffs.",
  },
  {
    icon: Type,
    title: "Design tokens with provenance",
    body: "Colour, type, spacing, radius, shadow, container and button tokens marked as measured or inferred.",
  },
  {
    icon: Boxes,
    title: "Reusable component inventory",
    body: "Recurring sections and UI patterns grouped across pages, with markup samples and observed styles.",
  },
  {
    icon: FileArchive,
    title: "Reconstruction package",
    body: "Markdown reports, JSON manifests, per-page briefs, screenshots, assets and a ready-to-use AI build prompt.",
  },
];

const steps = [
  ["Enter a URL", "Validate the target and choose crawl scope, depth and page budget."],
  ["Render and extract", "Playwright loads every discovered page. Evidence is stored per viewport."],
  ["Aggregate", "Tokens, components, responsive deltas and interaction signals are derived across pages."],
  ["Interpret (optional)", "A local Ollama model can add interpretation. Every result works without it."],
  ["Export", "Preview the documentation, then download a validated ZIP of the full package."],
];

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-7 items-center justify-center rounded border border-line bg-elevated text-accent">
              <ScanSearch className="size-4" />
            </span>
            <span className="text-[14px] font-semibold tracking-tight">Sitecraft Intel</span>
          </Link>
          <nav className="flex items-center gap-1.5">
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard">Dashboard</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href="/settings">Settings</Link>
            </Button>
            <Button asChild size="sm" variant="secondary" className="ml-1">
              <Link href="/projects/new">
                New analysis <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-line">
          <div className="dot-grid pointer-events-none absolute inset-0" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pb-24 lg:pt-20">
            <div>
              <Badge variant="accent" className="mb-5">
                <span className="size-1.5 rounded-full bg-accent" />
                Local-first · No paid services
              </Badge>
              <h1 className="max-w-2xl text-[38px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
                Rebuild any website
                <span className="block text-muted">from measured evidence.</span>
              </h1>
              <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted">
                Crawl an entire site, render every page in Chromium, and generate a reconstruction
                package that AI coding assistants can actually follow. Design tokens, component
                inventory, responsive analysis and a detailed build prompt — all stored locally.
              </p>
              <div className="mt-7 max-w-xl">
                <UrlStartForm />
                <p className="mt-2.5 text-[12px] text-faint">
                  You will review options and verify access before anything is crawled. Private and
                  loopback targets are blocked.
                </p>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[12px] text-faint">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-accent" /> SSRF guards on every request
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-accent" /> AI optional, never required
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Braces className="size-3.5 text-accent" /> SQLite + local filesystem
                </span>
              </div>
            </div>

            <div className="relative">
              <div className="rounded-xl border border-line bg-panel shadow-2xl shadow-black/40">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-[#2b3038]" />
                    <span className="size-2 rounded-full bg-[#2b3038]" />
                    <span className="size-2 rounded-full bg-[#2b3038]" />
                  </div>
                  <span className="font-mono text-[10.5px] text-faint">reconstruction package</span>
                </div>
                <div className="space-y-4 p-5">
                  <div className="flex items-center gap-2 text-[12px] text-muted">
                    <Layers3 className="size-3.5 text-accent" />
                    <span className="font-mono">website-analysis/</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 font-mono text-[11px] text-[#aeb6c0]">
                    {[
                      "README.md",
                      "reports/site-summary.md",
                      "reports/design-tokens.md",
                      "reports/components.md",
                      "reports/interactions.md",
                      "reports/content-and-seo.md",
                      "reports/recreation-prompt.md",
                      "tokens/tokens.json",
                      "tokens/sitemap.json",
                      "tokens/assets.json",
                      "pages/",
                      "assets/",
                      "screenshots/",
                    ].map((file) => (
                      <div key={file} className="flex items-center gap-2">
                        <span className="size-1 rounded-full bg-line-strong" />
                        {file}
                      </div>
                    ))}
                  </div>
                  <div className="rounded-lg border border-line bg-[#0a0c0f] p-3">
                    <div className="mb-2 flex items-center justify-between text-[10.5px] text-faint">
                      <span>extraction coverage</span>
                      <span className="font-mono">desktop + mobile</span>
                    </div>
                    {[
                      ["Computed styles", "sampled"],
                      ["Responsive diff", "measured"],
                      ["Assets", "downloaded"],
                      ["AI interpretation", "optional"],
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between border-t border-line/70 py-1.5 text-[11px] first:border-t-0">
                        <span className="text-muted">{label}</span>
                        <span className="font-mono text-accent">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="absolute -bottom-3 -right-3 hidden rounded-lg border border-line bg-elevated px-3 py-2 font-mono text-[10.5px] text-muted shadow-lg sm:block">
                1440×900 · 390×844
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <div className="mb-8 flex items-end justify-between gap-6">
            <div>
              <h2 className="text-[22px] font-semibold tracking-tight">Evidence first. Interpretation second.</h2>
              <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-muted">
                The deterministic pipeline works with no AI model installed. Every generated claim
                is traceable to a captured page, a computed style or an HTTP response.
              </p>
            </div>
          </div>
          <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {capabilities.map((capability) => (
              <div key={capability.title} className="bg-panel p-5">
                <capability.icon className="size-4 text-accent" />
                <h3 className="mt-3 text-[14px] font-medium">{capability.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{capability.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-y border-line bg-panel/40">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr]">
              <div>
                <h2 className="text-[22px] font-semibold tracking-tight">The workflow</h2>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">
                  Pause, resume or cancel at any point. Completed pages are preserved if a single
                  page fails.
                </p>
                <Button asChild variant="secondary" className="mt-5">
                  <Link href="/dashboard">
                    Open dashboard <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
              <ol className="grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
                {steps.map(([title, body], index) => (
                  <li key={title} className="bg-panel p-4">
                    <div className="font-mono text-[11px] text-faint">0{index + 1}</div>
                    <div className="mt-2 text-[13.5px] font-medium">{title}</div>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{body}</p>
                  </li>
                ))}
                <li className="flex items-center bg-panel p-4 text-[12px] text-faint">
                  Output is a ZIP archive. Nothing is uploaded.
                </li>
              </ol>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16">
          <div className="grid gap-6 rounded-xl border border-line bg-panel p-6 sm:grid-cols-[1.3fr_1fr] sm:p-8">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight">Designed for honest limitations</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
                This is a forensic analysis tool, not a site cloner. It respects robots.txt,
                never bypasses authentication, never submits forms, and records failed pages instead
                of fabricating results. If local AI is unavailable, the package says so.
              </p>
            </div>
            <ul className="space-y-2 text-[12.5px] text-muted">
              {[
                "No paid APIs or cloud infrastructure",
                "No anti-bot bypass or credentialed access",
                "No invented colours, copy or components",
                "No outside network access beyond the target",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-accent" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-[12px] text-faint sm:flex-row sm:items-center sm:justify-between">
          <span>Sitecraft Intel — local website intelligence engine</span>
          <div className="flex gap-4">
            <Link href="/dashboard" className="hover:text-ink">Dashboard</Link>
            <Link href="/settings" className="hover:text-ink">Settings</Link>
            <Link href="/projects/new" className="hover:text-ink">New analysis</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

# Architecture

## Overview

```
Browser (user) ──> Next.js App (UI + API routes) ──> Playwright Chromium ──> Target website
                                                    │
                                                    └─> SQLite (better-sqlite3 + Drizzle)
                                                    │
                                                    └─> Local filesystem (evidence, package, exports)
```

The app is a monorepo-style single Next.js project:

- `src/app/(app)/...` — authenticated-style app shell UI (dashboard, project sub-pages)
- `src/app/api/...` — JSON API routes powering the UI and any external client
- `src/app/page.tsx` — landing page
- `src/components/...` — UI primitives, landing, app shell, project screens
- `src/lib/crawler/...` — URL normalisation, robots, sitemap, SSRF, Playwright browser, evidence extraction, asset download
- `src/lib/jobs/...` — job controller, runner, events
- `src/lib/docs/...` — package generation, export (ZIP)
- `src/lib/ai/...` — optional local Ollama interpretation
- `src/lib/db/...` — SQLite client, migrations, schema
- `src/lib/security/...` — SSRF guards
- `src/lib/storage.ts` — data/package/evidence path helpers and safe resolution
- `src/types/...` — shared TypeScript types

## Analysis pipeline (job phases)

1. **queued** — job created from a project target.
2. **discovery** — robots.txt + sitemap seeding, URL normalisation/dedupe, pattern filtering, depth/page caps.
3. **analyzing** — per-page render (desktop + mobile) → evidence extraction → token/component/interaction aggregation → asset download.
4. **aggregating** — cross-page token & component rollups.
5. **ai** — optional local Ollama interpretation (validated, URL-filtered, stored separately).
6. **documenting** — generate reconstruction package files.
7. **completed** — export available.

Job statuses: `queued`, `running`, `paused`, `cancelling`, `completed`, `failed`, `cancelled`.

## Evidence model

Per page snapshot:

- computed styles sampled from the live DOM (colors, typography, spacing, radius, shadow, layout)
- fonts referenced (family, weight, source)
- design tokens with provenance (`measured` vs `inferred`) and evidence references
- component patterns with signatures, selector samples, HTML samples, style samples
- interactions observed via DOM events
- content/SEO signals (title, description, headings, canonicals, robots/canonical issues)
- assets referenced (type, dimensions, alt, section, license note)
- screenshots (desktop/mobile full-page) and raw rendered HTML

## Package model

`website-analysis/` contains:

```
README.md
reports/*.md
tokens/*.json
pages/*.md
assets/<kind>/
screenshots/<viewport>/
```

ZIP export wraps this directory as `website-analysis/`.

## Security model

- `src/lib/security/ssrf.ts` — host guard covering loopback, private ranges, metadata endpoints,
  protocol allow-list, DNS-rebinding resistance, redirect allow-listing.
- `src/lib/crawler/url.ts` — normalisation, trailing-colon fix, dedupe, pattern filters.
- `src/lib/crawler/assets.ts` — asset download with content-type check, size caps, budgets.
- `src/lib/crawler/browser.ts` — Playwright context with request interception, private-host
  blocking, media blocking, popup/download/dialog blocking.

## Persistence

SQLite via better-sqlite3 + Drizzle ORM with embedded migrations; WAL mode; foreign keys.

## Concurrency & job control

- One active job per process (in-process registry).
- Per-project job concurrency 1–3.
- Pause/resume/cancel with abort signal; resume continues undiscovered pages from persisted state.
- Partial failures preserved; retries per page.

## AI layer

- `src/lib/ai/ollama.ts` — model discovery, prompt assembly, response validation (Zod), screenshot
  vision support, digest building.
- AI output is stored under `projects.ai_summary` and per-snapshot `ai_interpretation`; it never
  overrides measured evidence.

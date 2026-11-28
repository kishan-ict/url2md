# Sitecraft Intel — Website Intelligence & Reconstruction Engine

Local-first engine that crawls an entire website, measures its real rendered design and
assets in a headless browser, optionally interprets the evidence with a local AI model, and
emits a reconstruction package that AI coding assistants can actually follow.

There is no hosted service, no paid API and no required AI backend. The analysis pipeline is
fully deterministic and works with zero AI models installed; local Ollama is used only as an
optional second opinion.

## What it does

1. **Crawls** a whole site — robots.txt respected, sitemap indexes and sitemaps discovered,
   URLs normalised/deduped/canonicalised, depth and page caps applied, failures captured.
2. **Renders** every discovered page in headless Chromium at **desktop 1440×900** and
   **mobile 390×844**, captures full-page screenshots and raw rendered HTML.
3. **Extracts** computed CSS (colours, typography, spacing, radius, shadows, layout), fonts,
   design tokens with provenance, component patterns, asset references, interactions and
   content/SEO signals.
4. **Downloads** referenced images, icons and fonts into the package (with per-asset size caps
   and a project-wide budget).
5. **Optionally interprets** the evidence via a local Ollama model (JSON-validated, URL-filtered,
   stored separately; never overrides measurements).
6. **Generates** a reconstruction package under `website-analysis/` and exports it as a ZIP.

## Non-negotiable guarantees

- **Zero cost**: no paid APIs, no SaaS, no hosting dependency. Local SQLite + local filesystem.
- **Zero AI required**: deterministic extraction always runs; AI is opt-in.
- **No fake data**: every reported value traces to a captured page, computed style or HTTP
  response. Inferred values are labelled as such.
- **No dead buttons**: reported interactions come from observed DOM behaviour.
- **Security**: SSRF / private-IP / metadata-endpoint / DNS-rebinding protections on every
  outbound request; auth and anti-bot protections are never bypassed; media downloads are
  size-capped and content-type checked.

## Quick start

```bash
npm install
cp .env.example .env
npm run dev        # http://localhost:3000
```

Then open <http://localhost:3000>, enter a public website URL, review the crawl options and
start the analysis.

### Tests

```bash
npm test           # unit + integration (vitest)
npm run test:e2e   # Playwright end-to-end (starts its own dev server + fixture site)
npm run typecheck
npm run build
```

### Local fixture site (used by tests and manual verification)

```bash
node scripts/fixture-server.mjs     # serves fixtures/site on http://127.0.0.1:4321
```

## Reconstruction package

```
website-analysis/
  README.md
  reports/
    site-summary.md
    design-tokens.md
    components.md
    interactions.md
    content-and-seo.md
    recreation-prompt.md
  tokens/
    tokens.json
    sitemap.json
    assets.json
  pages/
    <page>.html.md
  assets/
    images|logos|icons|fonts/
  screenshots/
    desktop/
    mobile/
```

ZIP exports land in the project's `exports/` folder as
`<slug>-<timestamp>.zip` and can be downloaded via the API or the export centre UI.

## Tech stack

- Next.js 16 (App Router, Turbopack) + React 19 + TypeScript
- Tailwind CSS v4 with shadcn-style UI primitives (Radix) and lucide-react icons
- Node.js runtime for the analysis backend (Playwright Chromium, fetch-based HTTP)
- SQLite via better-sqlite3 + Drizzle ORM (embedded migrations)
- Zod validation, Vitest + Playwright Test
- Optional local Ollama for AI interpretation

## Documentation

- [INSTALLATION.md](./INSTALLATION.md)
- [DEPLOYMENT.md](./DEPLOYMENT.md)
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [API.md](./API.md)
- [DATABASE.md](./DATABASE.md)
- [HANDOFF.md](./HANDOFF.md)
- [DEPLOYMENT_CHECKLIST.md](./DEPLOYMENT_CHECKLIST.md)

## Status

The engine is implemented and verified end-to-end against a local fixture website
(5 pages, screenshots, tokens, components, interactions, assets, docs and ZIP export).
Residual work tracked in [HANDOFF.md](./HANDOFF.md).

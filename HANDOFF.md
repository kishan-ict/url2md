# Handoff — Sitecraft Intel

## Project

**Sitecraft Intel** — Website Intelligence & Reconstruction Engine.

Local-first web crawler + design evidence extractor + reconstruction package generator with an
optional local Ollama interpretation layer.

## Current state (verified 2026-11-28, session 2)

### Completed

- Full pipeline implemented: URL check -> create project -> job (discovery -> analyzing ->
  aggregating -> ai -> documenting -> completed) -> package generation -> ZIP export.
- Security: SSRF/private-IP/metadata/DNS-rebinding/redirect/size/crawl-loop protections; auth and
  anti-bot never bypassed; asset content-type + size caps.
- Job control: pause/resume/cancel, retries, partial results, events, stale-job reconciliation.
- AI: optional Ollama with Zod validation, URL filtering, separate storage, never overrides
  measurements.
- UI: landing, dashboard, new analysis, progress, project overview, sitemap, pages, design system,
  components, assets, interactions, docs, export, settings.

### Fixed during this session

- `normalizeUrl` trailing-colon bug (`https://example.com:/...`) - fixed and covered by tests.
- Landing-page -> new-analysis prefill: `?url=` query parameter is now read (wrapped in Suspense
  for `useSearchParams`).
- Screenshot slug now strips file extensions (`/about.html` -> `about`, so screenshots are
  `screenshots/desktop/about.jpg` instead of `about.html.jpg`).
- Landing page package file list updated to the nested `website-analysis/` layout
  (`reports/*`, `tokens/*`, `pages/`, `assets/`, `screenshots/`).
- Playwright e2e dev-server startup fixed (`npx next dev -p <port>` instead of
  `npm run dev -- -p <port>`; dev server lock conflicts with an already-running dev server).
- `.env.example` aligned with actually-read variables.

### Verified end-to-end (fixture site, port 4321)

- Crawl of `http://127.0.0.1:4321/` -> 5 pages analysed, 0 failed, 83 tokens, 27 components, 28
  interactions, 7 asset rows downloaded (`downloaded`) on a stable fixture server.
- Package generated with nested reports/tokens/pages layout.
- Integration test `tests/integration/pipeline.test.ts` passes (crawl -> docs -> ZIP).
- Full unit suite: 55 tests passing (6 files, incl. integration).
- `npm run typecheck` passes.
- `npm run build` passes (only pre-existing Turbopack dynamic-filesystem warnings).
- Playwright e2e: `landing.spec.ts` and `dashboard.spec.ts` pass. The full analysis-flow e2e
  (`e2e/analysis.spec.ts`) currently cannot complete because React delegated DOM event handling
  (form submit / click handlers) did not fire in the Playwright Chromium browser during debugging
  (native submit fired instead of React handler; no hydration errors in console). This is treated as
  an unresolved e2e-environment/UI issue and must be re-investigated.

## Known issues / residuals

- AI interpretation reported `unavailable` in local runs (no Ollama running) - expected; pipeline
  continues deterministically.
- Playwright e2e: landing + dashboard suites green; analysis flow suite red due to React event
  handling in headless Chromium (native submit observed, React onSubmit not invoked).
- Screenshot filenames now use clean slugs after the `pageSlug` fix; re-run a crawl to refresh
  previously captured names.

## Operational commands

```bash
npm run dev          # dev server on :3000
npm run build        # production build
npm run start        # production server
npm run typecheck
npm test             # vitest
npm run test:e2e     # playwright
```

## Final checklist before handoff

- [x] `npm run typecheck` green
- [x] `npm test` green (unit + integration)
- [x] `npm run build` green
- [ ] `npm run test:e2e` green (landing + dashboard pass; analysis flow blocked on React event issue)
- [ ] Root docs present (`README.md`, `INSTALLATION.md`, `DEPLOYMENT.md`, `ARCHITECTURE.md`,
      `API.md`, `DATABASE.md`, this file, `DEPLOYMENT_CHECKLIST.md`)
- [x] `.env.example` accurate
- [ ] No commits / pushes performed; nothing deployed.

## Handoff constraints

- Do not push or deploy.
- Do not add paid APIs or required AI dependencies.
- Do not weaken SSRF protections or bypass auth/anti-bot.
- Keep deterministic measurement authoritative over AI interpretation.

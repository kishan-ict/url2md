# API

Base URL: `http://localhost:3000/api` (or the deployed origin).

All endpoints return JSON. Errors use `{ "error": string }`; validation failures use
`{ "error": "Validation failed", "issues": [...] }`.

## Health

### `GET /api/health`

```json
{
  "ok": true,
  "version": "1.0.0",
  "dataDir": "C:\\...\\data",
  "database": "C:\\...\\data/sitecraft.db",
  "databasePresent": true,
  "privateTargetsAllowed": false,
  "timestamp": "2026-11-28T09:24:38.985Z"
}
```

## URL check

### `POST /api/check-url`

Body: `{ "url": "https://example.com" }`

Response: `WebsiteCheckResponse` — reachability, final URL, title, description, content type,
response time, normalized URL, origin, optional error.

## Projects

### `GET /api/projects`

Lists projects.

### `POST /api/projects`

Body: `{ "url": "https://example.com", "name": "optional", "options": { ...CrawlOptions } }`

Creates a project and starts an analysis job (returns `{ project, jobId }`).

### `GET /api/projects/[id]`

Returns the project summary including current job, counts and settings.

### `POST /api/projects/[id]/analyze`

Re-runs the analysis for a project.

## Jobs

### `GET /api/jobs/[jobId]`

Returns job status, phase, progress, counters, error and recent events.

### `POST /api/jobs/[jobId]/pause`

Pauses a running job.

### `POST /api/jobs/[jobId]/resume`

Resumes a paused job.

### `POST /api/jobs/[jobId]/cancel`

Cancels a running job.

## Pages

### `GET /api/projects/[id]/pages`

Lists discovered/analysed pages with status, depth, canonical, duplicates, screenshots, responsive diff.

### `GET /api/projects/[id]/pages/[pageId]`

Returns page detail with snapshots, assets and interactions.

## Evidence

### `GET /api/projects/[id]/tokens`

Design tokens with category, value, count, source and evidence.

### `GET /api/projects/[id]/components`

Component observations with type, name, occurrences, page count, signature, selector/HTML/style
samples and interpretation/confidence.

### `GET /api/projects/[id]/assets`

Asset inventory with download status, local path, sha256, size, dimensions, alt and licence note.

### `GET /api/projects/[id]/interactions`

Observed interactions with type, selector, label, evidence and viewport.

## Documents

### `GET /api/projects/[id]/documents`

Lists generated package files (path, size, modified).

### `GET /api/projects/[id]/files?path=<relative>`

Serves a generated package file (must be inside the package directory) as an inline/downloadable
response.

## Exports

### `GET /api/projects/[id]/exports`

Lists exports.

### `POST /api/projects/[id]/exports`

Creates a ZIP export (`exports/<slug>-<timestamp>.zip`).

### `GET /api/projects/[id]/exports/[exportId]/download`

Downloads the export file.

### `DELETE /api/projects/[id]/exports?exportId=<exportId>`

Deletes an export record and file.

## Settings

### `GET /api/settings`

Returns local AI settings (Ollama URL, model, AI enabled, screenshots to AI).

### `PUT /api/settings`

Updates local AI settings.

### `POST /api/settings/test`

Tests the configured Ollama endpoint.

## Stats

### `GET /api/stats`

Aggregate counters: projects, running, completed, analyzed pages, tokens, components, assets, exports.

## Crawl options

Shared by project create/analyze payloads via `CrawlOptions` (Zod-validated and clamped):

| Field | Default | Bounds |
| --- | --- | --- |
| `maxPages` | 25 | 1–200 |
| `maxDepth` | 3 | 0–6 |
| `concurrency` | 1 | 1–3 |
| `includePatterns` | `[]` | max 20 |
| `excludePatterns` | `[]` | max 20 |
| `analyzeMobile` | true | boolean |
| `captureScreenshots` | true | boolean |
| `downloadAssets` | true | boolean |
| `maxAssetBytes` | 8388608 | 64 KiB–64 MiB |
| `maxTotalAssetBytes` | 201326592 | 1 MiB–1 GiB |
| `respectRobots` | true | boolean |
| `useSitemap` | true | boolean |
| `requestDelayMs` | 350 | 0–10000 |
| `navigationTimeoutMs` | 30000 | 5000–90000 |
| `maxScreenshotHeight` | 8000 | 1200–20000 |
| `useAi` | true | boolean |
| `sameOriginOnly` | true | boolean |

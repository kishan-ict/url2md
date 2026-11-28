# Installation

## Prerequisites

- **Node.js** >= 20.9 (the project was verified on Node 24)
- **npm** >= 11
- **SQLite** — embedded via `better-sqlite3` (native module, installed automatically by npm)
- **Playwright Chromium** — `npx playwright install chromium`
- **Optional**: [Ollama](https://ollama.com) running locally for AI interpretation

## Install

```bash
git clone <repository-url> sitecraft-intel
cd sitecraft-intel
npm install
npx playwright install chromium
cp .env.example .env
```

## Environment

`.env.example` documents every supported variable:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATA_DIR` | `./data` | Root directory for DB, evidence, packages, assets, exports |
| `DATABASE_PATH` | `<DATA_DIR>/sitecraft.db` | Explicit SQLite database path |
| `PORT` | `3000` | Port for the Next.js production server |
| `ALLOW_PRIVATE_TARGETS` | `0` | Set to `1` only for automated tests against a local fixture site |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Local Ollama base URL |
| `OLLAMA_MODEL` | *(empty)* | Ollama model name used for AI interpretation |

Notes:

- Private/loopback targets are **blocked by default**. Never enable `ALLOW_PRIVATE_TARGETS=1`
  outside local/test environments.
- The AI layer is optional; when Ollama is unreachable the deterministic pipeline still
  completes and records the failure as a warning.

## Run (development)

```bash
npm run dev
```

Open <http://localhost:3000>.

## Run (production)

```bash
npm run build
npm run start
```

The build produces a standard Next.js production bundle; no server-side runtime other than Node
is required.

## Database migrations

Migrations live in `drizzle/` and are applied automatically at startup by the embedded Drizzle
client. Manual generation:

```bash
npm run db:generate
npm run db:studio
```

## Tests

```bash
npm test            # Vitest unit + integration suites
npm run test:e2e    # Playwright end-to-end suite (own dev server + fixture site)
npm run typecheck
```

The integration suite crawls the local fixture site
(`fixtures/site`, served by `scripts/fixture-server.mjs` on port 4321) and verifies evidence,
package generation and ZIP export.

# Deployment

Sitecraft Intel is a **local-first** application by design. It runs entirely on the machine
that performs the analysis and stores all artefacts locally.

## Deployment targets

### 1. Local machine (default, recommended)

```bash
npm run build
npm run start
```

- Binds to `PORT` (default `3000`)
- Serves the UI and API on the same origin
- Data directory defaults to `./data`

### 2. Internal network host

Any Node.js host with at least 2 GB free RAM (Playwright Chromium) and disk space for evidence,
screenshots and assets:

```bash
npm ci
npm run build
npm run start
```

Point `DATA_DIR` (and optionally `DATABASE_PATH`) at a persistent volume so analyses survive
restarts.

### 3. Container (optional)

The app has no native runtime dependencies beyond Node; a standard Node 20 image works:

```dockerfile
FROM node:20-slim
RUN apt-get update && apt-get install -y chromium && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN npm ci && npx playwright install --with-deps chromium
ENV ALLOW_PRIVATE_TARGETS=0
EXPOSE 3000
CMD ["npm", "run", "start"]
```

## Environment checklist for deployment

- [ ] `ALLOW_PRIVATE_TARGETS` is `0` (or unset) — never `1` on any host reachable by others.
- [ ] `DATA_DIR` points to persistent storage.
- [ ] Ollama is either running locally or left unreachable (AI optional).
- [ ] Firewall restricts access to the application port (it analyses arbitrary sites and holds
      crawl job state).
- [ ] TLS termination handled by a reverse proxy if exposed beyond localhost.

## Security notes

- Every outbound crawl/download goes through SSRF, private-range, metadata and DNS-rebinding
  guards.
- Auth and anti-bot protections are never bypassed.
- Asset downloads are content-type and size capped, with per-project byte budgets.
- Raw evidence is kept outside the export package (`evidence/`); the ZIP contains only the
  reconstruction package.

## Production behaviour

- Single active analysis per process; job concurrency is 1–3 per project.
- Pause/resume/cancel supported via API and UI.
- Partial results preserved when individual pages fail.

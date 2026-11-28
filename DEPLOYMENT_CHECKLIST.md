# Deployment Checklist

## Pre-flight

- [ ] Node.js >= 20.9 installed
- [ ] `npm install` completed
- [ ] `npx playwright install chromium` completed
- [ ] `.env` created from `.env.example`
- [ ] `ALLOW_PRIVATE_TARGETS` is `0` (or unset) unless running automated tests against a local fixture
- [ ] `DATA_DIR` points to writable persistent storage

## Build & run

- [ ] `npm run build` completes without errors
- [ ] `npm run start` starts the production server
- [ ] Health check `GET /api/health` returns `ok: true`

## Verification

- [ ] `npm run typecheck` passes
- [ ] `npm test` passes (unit + integration)
- [ ] `npm run test:e2e` passes
- [ ] Manual crawl against local fixture site completes with all expected pages analysed

## Security sign-off

- [ ] No `ALLOW_PRIVATE_TARGETS=1` in production config
- [ ] Reverse proxy / TLS configured if exposed beyond localhost
- [ ] Firewall restricts access to the app port

## Handoff

- [ ] Documentation files present and current
- [ ] No commits or pushes performed
- [ ] No deployment performed
- [ ] Background dev/test servers stopped

# HotelAI local setup (Windows + Docker Desktop)

Upstream reference: README "Local development (source checkout)" and `SETUP_PROMPT.md`.

## Prerequisites

- Git, Docker Desktop (running), **Node.js 24.24+ in the 24.x line** (not 25), pnpm 12.18 via Corepack (`corepack enable`).
- Recommended: run inside WSL2 (Ubuntu) with the repo in the Linux filesystem (`~/src/hotelai`), not `/mnt/c`. Installs and file watching are much faster there, and the scripts assume a Unix shell.

## Steps

```bash
git clone https://github.com/<you>/hotelai.git && cd hotelai
git remote add upstream https://github.com/elie222/rakazo.git
corepack enable && pnpm -v                    # expect 12.18.x
node scripts/hotelai/gen-env.mjs              # creates .env with generated secrets
pnpm install --frozen-lockfile

# Postgres on 127.0.0.1:5433 (matches DATABASE_URL written by gen-env)
docker compose --env-file .env -f infra/compose/docker-compose.yml \
  -f infra/compose/docker-compose.postgres-host.yml up postgres -d

pnpm sandbox:build    # optional: only if you want bot computers locally
pnpm dev              # migrates, generates Prisma client, starts api/worker/web
```

Open http://127.0.0.1:5173, create an account, connect a model (or set `OPENROUTER_API_KEY` in `.env`).

## Baseline health (must be green before any agent changes code)

```bash
pnpm lint
pnpm check
pnpm test
pnpm test:integration   # needs Docker
```

Record the results in `PLAN.md` under "Baseline".

## Kickoff prompt for the coding agent (after PLAN.md is written)

> Read PLAN.md, UPSTREAM.md, CLAUDE.md and CONTRIBUTING.md. Implement every unchecked item in PLAN.md on a new branch off `main`. Put new code in new modules (`packages/hotel-*`, new migrations) and list any upstream file you change in UPSTREAM.md. After each item run `pnpm lint`, `pnpm check` and `pnpm test`, fix regressions, and tick the item in PLAN.md. Every new table needs `spaceId` and RLS policies matching Rakazo's, with cross-tenant tests written first. Once the code is done, start the app and verify the new UI and API flows end to end in the browser. Never read or print `.env` values. Keep going until every item is verified.

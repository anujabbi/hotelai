# HotelAI — implementation plan

> **Status: skeleton.** To be written in the spec session (plan with an LLM against `docs/`, `packages/db/prisma/schema.prisma` and the oRPC routes) before any code is generated. Background: the project docs "Core customer ask — requirements & feasibility" and "Fork decision: OpenMausBot vs Rakazo".

## 0. Baseline (Rakazo v0.30.0, before any HotelAI change)

Run on 2026-12-15 in WSL2 Ubuntu (Node 24, Docker Desktop, `pnpm test --maxWorkers=4`).

- `pnpm lint`: no errors (53 warnings, 39 infos in upstream code)
- `pnpm check`: 25/25 packages pass
- `pnpm test`: 2,165 files / 37,920 tests pass. **5 files (44 tests) fail; all are upstream maintainer tooling, not product code. Treat as known failures and do not fix:**
  - `.agents/skills/pr-watch/pr-digest.test.ts`
  - `packages/testkit/src/screenshots/playwright-artifact-publication.test.ts`
  - `infra/updater/src/model-catalog-workflow.test.ts`
  - `packages/testkit/src/infra/compose-installer-smoke.test.ts`
  - `apps/desktop/src/main/updates/release-feed.test.ts`
- `pnpm test:integration` (`taskset -c 0-5`): 250 files / 2,093 tests, all pass (~12 min), including all 242 `*.postgres.test.ts` RLS/database suites

A change is a regression only if it fails a test outside this list.

## 1. Goal & scope

Clickable demo first (target 2–3 weeks), then a single-family pilot.

- Tenant = one hotel family = one Rakazo **Space** inside its own **Organization**.
- Demo slice: seeded 12-hotel mixed-brand family, hotels → departments nav, 4–5 bots, daily brief, approval card for an outbound SMS, "ask why" over synthetic metrics.
- Out of scope: replacing brand PMS, revenue management, distribution, GDS/OTA.

- [ ] Confirm demo scope and acceptance criteria

## 2. Database & schema changes

Every new table gets `spaceId` plus the same `*_tenant` / `*_system` RLS policies Rakazo uses (see `packages/db/src/database/row-security.ts`). Cross-tenant isolation tests are written first.

- [ ] `Hotel` (brand, PMS type)
- [ ] `Department` (hotel-scoped or cross-cutting)
- [ ] `BotAssignment` (bot ↔ department)
- [ ] `Sop` (scope: family / brand / hotel / department, precedence, override)
- [ ] `DailyHotelMetrics` (occupancy, ADR, RevPAR, labour hours, review score)
- [ ] Cross-tenant isolation tests (`*.postgres.test.ts`)

## 3. Backend, worker & tool touchpoints

- [ ] Night-audit ingestion v0: CSV upload/email-in → parser → `DailyHotelMetrics`; PDF via LLM extraction with schema validation
- [ ] Tools: `query_metrics`, `get_sops(scope)`, `send_message` (always-ask approval, never judge)
- [ ] SOP resolver (family → brand → hotel → department) injected into bot instructions per run
- [ ] Approver-role check on approvals
- [ ] Audit `runAsSystem` call sites that touch our tables

## 4. UI/UX changes (web only for now)

- [ ] Left nav: hotels → departments
- [ ] Department view: bot roster + insights panel
- [ ] Portfolio view
- [ ] Seed script: fictional 12-hotel family, ~90 days of synthetic metrics

Disable for HotelAI deployments (config-gated, code kept): sandbox computers, Electron, Expo, voice.

## 5. Definition of done

- `pnpm lint`, `pnpm check`, `pnpm test` green
- `pnpm test:integration` green, including new isolation tests
- `pnpm test:e2e` green; new flows walked end-to-end in the browser at http://127.0.0.1:5173
- Security pass on `git diff main...` (RLS bypasses, secret leakage, SSRF / loopback access)

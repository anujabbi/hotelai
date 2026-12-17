# Upstream

HotelAI is a fork of [Rakazo](https://github.com/elie222/rakazo) (Apache-2.0), used as a starter kit.

|                    |                                              |
| ------------------ | -------------------------------------------- |
| Upstream repo      | https://github.com/elie222/rakazo            |
| Forked from        | tag `v0.30.0` (Release v0.30.0, Dec 14 2026) |
| Upstream commit    | `4288e398707f98bfbcfbc80370cf66c2c575569a`   |
| Fork date          | 2026-12-15                                   |
| Our default branch | `main` (created from `v0.30.0`)              |

## Merge policy

- Upstream is beta with near-daily commits and breaking changes. We do **not** track `main`.
- Our code lives in new modules (`packages/hotel-*`, new `apps/*` routes, new Prisma migrations). Avoid editing upstream files unless necessary, and keep those edits small and listed below so merges stay possible.
- Pull upstream only deliberately: at most monthly before the pilot, and only from a tagged release (`git fetch upstream --tags && git merge v0.X.Y`), with `pnpm lint && pnpm check && pnpm test && pnpm test:integration` green afterwards.
- After the first pilot goes live, upstream merges need an explicit decision.

## Licensing

- Keep `LICENSE` and `NOTICE` intact. Add our own copyright to `NOTICE` for new files.
- On every upstream merge, re-check that no non-Apache folder (e.g. `ee/`, `enterprise/`) has appeared.

## Upstream files we have changed

_None yet._ New files only: `PLAN.md`, `UPSTREAM.md`, `docs/hotelai/`, `scripts/hotelai/`,
`.github/workflows/hotelai-cicd.yml`.

## Upstream CI workflows

Rakazo's workflows in `.github/workflows/` are kept (upstream tests read some of them) but
**disabled in GitHub** (`docs/hotelai/CICD.md` step 1). After every upstream merge, disable any new
upstream workflow the same way.

# HotelAI local setup (Windows: use WSL2 Ubuntu)

Upstream reference: README "Local development (source checkout)" and `SETUP_PROMPT.md`.

Develop inside WSL2 Ubuntu, not native Windows. On native Windows, ~70 test files fail for
platform reasons, symlinks (`.claude/skills`, `apps/exact/CLAUDE.md`) check out as plain files,
and the suite takes ~50 minutes. In WSL2 it runs in ~10 minutes with only the known failures
listed in `PLAN.md` §0. macOS works natively too.

## One-time machine setup (Windows)

1. Install Ubuntu: `wsl --install -d Ubuntu` (PowerShell), then create the Linux user.
2. Docker Desktop → Settings → Resources → WSL integration → enable Ubuntu → Apply & restart.
   If `docker info` in Ubuntu says permission denied:
   `sudo groupadd -f docker && sudo usermod -aG docker $USER`, then `wsl --shutdown` and reopen.
3. Give WSL enough memory. With 16 cores the test runner starts ~15 workers, which overflows
   WSL's default (half of RAM). Create `C:\Users\<you>\.wslconfig`:

   ```ini
   [wsl2]
   memory=10GB
   swap=8GB
   ```

   then `wsl --shutdown`.
4. In Ubuntu: `sudo apt update && sudo apt install -y curl git build-essential`, install
   [nvm](https://github.com/nvm-sh/nvm), then `nvm install 24` and `corepack enable`.
   Use Node 24 (24.24+): Node 26.15+ is also supported but no longer ships Corepack.
5. Reuse Windows Git's GitHub sign-in for the private repo:

   ```bash
   git config --global credential.helper "/mnt/c/Program\ Files/Git/mingw64/bin/git-credential-manager.exe"
   ```

## Project setup (in Ubuntu)

Keep the checkout in the Linux filesystem (`~/src/hotelai`), never under `/mnt/c`.

```bash
mkdir -p ~/src && cd ~/src
git clone https://github.com/anujabbi/hotelai && cd hotelai
git remote add upstream https://github.com/elie222/rakazo.git
node scripts/hotelai/gen-env.mjs              # creates .env with generated secrets
pnpm install --frozen-lockfile                # ignore "Agent skills awaiting approval"

# Postgres on 127.0.0.1:5433 (matches DATABASE_URL written by gen-env)
docker compose --env-file .env -f infra/compose/docker-compose.yml \
  -f infra/compose/docker-compose.postgres-host.yml up postgres -d

pnpm dev    # migrates, generates Prisma client, starts api/worker/web
```

Open http://127.0.0.1:5173 in the Windows browser and create an account. Without email delivery
the verification link is printed in the `pnpm dev` output. Connect a model in onboarding or set
`OPENROUTER_API_KEY` in `.env`. `pnpm sandbox:build` is only needed for bot computers, which
HotelAI does not use.

## Checks

```bash
pnpm lint
pnpm check
pnpm test --maxWorkers=4 2>&1 | tee test-results.txt   # full suite, ~10 min
taskset -c 0-5 pnpm test:integration                   # needs Docker, ~12 min
```

`taskset` caps the CPUs Vitest sees, since this command takes no worker limit and 15 parallel
database suites overflow WSL memory. Stop `pnpm dev` first. `stderr` lines with ERROR/WARN during tests are expected logging, not failures. Compare
failures with the known list in `PLAN.md` §0. Day to day, run only the tests that cover a
change (e.g. `pnpm exec vitest run packages/<pkg>/src/<area>`).

## Kickoff prompt for the coding agent (after PLAN.md is written)

> Read PLAN.md, UPSTREAM.md, CLAUDE.md and CONTRIBUTING.md. Implement every unchecked item in PLAN.md on a new branch off `main`. Put new code in new modules (`packages/hotel-*`, new migrations) and list any upstream file you change in UPSTREAM.md. After each item run `pnpm lint`, `pnpm check` and the tests covering the change, fix regressions (ignore the known failures in PLAN.md §0), and tick the item in PLAN.md. Every new table needs `spaceId` and RLS policies matching Rakazo's, with cross-tenant tests written first. Once the code is done, start the app and verify the new UI and API flows end to end in the browser. Never read or print `.env` values. Keep going until every item is verified.

## Deploying

See [DEPLOY.md](./DEPLOY.md) for the demo and production server.

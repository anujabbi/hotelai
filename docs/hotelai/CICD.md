# HotelAI CI/CD

`.github/workflows/hotelai-cicd.yml` does two things:

- **Checks**, on every push to `main` and every pull request: `pnpm lint`, `pnpm check`, and the
  unit tests related to the files that changed (`vitest --changed`). Run the full suite from the
  Actions tab with **Run workflow → full tests**. The known upstream failures in `PLAN.md` §0 are
  excluded. Integration tests are not run in CI; run them locally before big merges.
- **Deploy**, after checks pass on `main`: GitHub connects to the demo server over SSH with a key
  that can only run Rakazo's deploy launcher. The server pulls `main`, builds the images, and
  replaces containers one at a time, rolling back if the new version isn't healthy
  (`infra/compose/deploy-main.sh`). The site stays up during a deploy.

Day to day: merge or push to `main`, and the demo server updates itself 20–40 minutes later.

## One-time setup

Do this after the server is running (`docs/hotelai/DEPLOY.md` steps 1–6).

### 1. Turn off Rakazo's own workflows

The fork includes 33 upstream workflows (desktop and mobile releases, screenshots, review bots).
They expect Rakazo's secrets and runners, and on a private repo they spend Actions minutes. Upstream
tests read some of those files, so we disable them in GitHub instead of deleting them. In Ubuntu:

```bash
sudo apt install -y gh
gh auth login            # GitHub.com → HTTPS → log in with a browser
cd ~/src/hotelai
```

Turn Actions on (GitHub → Settings → Actions → General → **Allow all actions**), then right away:

```bash
for file in .github/workflows/*.yml; do
  name="$(basename "$file")"
  [ "$name" = hotelai-cicd.yml ] && continue
  gh workflow disable "$name" -R anujabbi/hotelai
done
gh workflow list -R anujabbi/hotelai --all
```

Only **HotelAI CI/CD** should show as `active`. After merging an upstream release, run the loop
again to disable any new upstream workflow.

### 2. Create a deploy key for GitHub (in Ubuntu)

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/hotelai_ci -C "github-actions-deploy"
cat ~/.ssh/hotelai_ci.pub
```

### 3. Let that key run deploys, and nothing else (on the server)

SSH in as `deploy` and run:

```bash
cd /srv/rakazo
sudo install -m 0755 infra/compose/deploy-launcher.sh /usr/local/sbin/rakazo-deploy-main
sudo install -d -m 755 /etc/rakazo
printf 'RAKAZO_DEPLOY_DIR=/srv/rakazo\nRAKAZO_DEPLOY_IMAGE=\n' | sudo tee /etc/rakazo/deploy.env >/dev/null
sudo chmod 644 /etc/rakazo/deploy.env
nano ~/.ssh/authorized_keys
```

Add one line at the end, with `ssh-ed25519 AAAA… github-actions-deploy` replaced by the whole
public key from step 2:

```text
restrict,command="/usr/local/sbin/rakazo-deploy-main" ssh-ed25519 AAAA… github-actions-deploy
```

`restrict` turns off shells, port forwarding and everything else; `command=` means the key can only
start a deploy of a commit that is already on `main`. `RAKAZO_DEPLOY_IMAGE=` (empty) makes the
server build images itself, since we don't publish images from CI.

Test it from Ubuntu. The first deploy takes 10–20 minutes:

```bash
ssh -i ~/.ssh/hotelai_ci deploy@<server-ip> deploy-main
```

### 4. Give GitHub the key and the server address

1. Get the server's host key so GitHub can verify it's talking to your server:

   ```bash
   ssh-keyscan -t ed25519 <server-ip>
   ```

2. GitHub → `anujabbi/hotelai` → **Settings → Environments → New environment** → name it `demo`.
3. In the `demo` environment, add:
   - **Secret** `DEMO_SSH_PRIVATE_KEY`: the whole output of `cat ~/.ssh/hotelai_ci`, including
     the `BEGIN` and `END` lines.
   - **Secret** `DEMO_SSH_KNOWN_HOSTS`: the line printed by `ssh-keyscan`.
   - **Variable** `DEMO_SSH_HOST`: the server's IP address (or its domain, once it has one).

Until `DEMO_SSH_HOST` is set, the workflow runs checks only and skips the deploy.

### 5. Try it

Push any small change to `main`, then watch **Actions → HotelAI CI/CD**. When the deploy job is
green, the change is live.

## Costs and limits

- GitHub Free includes 2,000 Actions minutes a month for private repos (Linux). A typical run is
  10–15 minutes of checks plus the deploy wait. Check usage under Settings → Billing.
- The deploy builds on the demo server, so the server briefly works harder during deploys.
- Pushes that land while a deploy is running queue behind it. The launcher never deploys an older
  commit over a newer one.

## Production later

For the pilot server, repeat steps 2–4 with a separate `production` environment and key, and change
the workflow so production deploys only when started by hand (`workflow_dispatch`) or from a
release tag, never on every push.

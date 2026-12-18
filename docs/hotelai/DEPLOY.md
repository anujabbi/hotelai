# Deploying HotelAI

HotelAI runs on one Linux VM with Rakazo's production Compose stack
(`infra/compose/docker-compose.prod.yml`): Postgres, migrations, API, worker, web and Caddy for
automatic HTTPS. Upstream reference: `docs/self-host-production.md`, `docs/self-host-backups.md`.

**Why not Render or Railway:** their one-click templates deploy Rakazo's published image, not this
repository, and connect to Postgres as the owner, so row-level security (tenant isolation) is off.
The Compose stack builds from our checkout and connects as `rakazo_app`, so RLS is enforced.

## Stages

|                    | Demo server                                    | Pilot / production                                       |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------- |
| Data               | Fictional hotel family, synthetic metrics only | Real client data (night audits, QuickBooks, brand SOPs)  |
| Who signs in       | You plus a few invited prospects               | Client family members                                    |
| Must be done first | Steps below                                    | Everything below **plus** the pilot checklist at the end |

Never put real client data on the demo server.

## What you need

1. **A domain** you control, for example `demo.yourcompany.com` (demo) and `app.yourcompany.com` (pilot).
2. **A cloud VM**: Ubuntu 24.04 LTS, 4 vCPU, **8 GB RAM**, 80+ GB disk, US region (DigitalOcean,
   Hetzner US, or similar). Turn on the provider's automatic backups/snapshots.
3. **A model key** owned by the company: `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY`.
4. **Transactional email** for verification and password reset: a [Resend](https://resend.com)
   API key with your domain verified (`EMAIL_PROVIDER=resend`), or any SMTP URL (`SMTP_URL`).
   Without email, invited users can't verify their address.
5. **Your SSH key** (`ssh-keygen -t ed25519` in Ubuntu/WSL if you don't have one).

## 1. Create the server and point the domain

1. Create the VM with your SSH key. Note its public IPv4 (and IPv6 if any).
2. At your DNS provider, add an `A` record (and `AAAA` for IPv6) for `demo.yourcompany.com` → the VM.
3. In the cloud firewall (if the provider has one), allow inbound TCP 22, 80, 443 and UDP 443 only.

## 2. Prepare the server

SSH in as root (`ssh root@<server-ip>`) and run:

```bash
# Updates, git, and Docker Engine from Docker's own repository
apt-get update && apt-get -y upgrade && apt-get install -y git ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
apt-get update && apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# A key-only deploy user with passwordless sudo (logins are SSH-key-only after hardening)
adduser --disabled-password --gecos "" deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/ && chown deploy:deploy /home/deploy/.ssh/authorized_keys
usermod -aG sudo deploy
echo "deploy ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/deploy && chmod 440 /etc/sudoers.d/deploy && visudo -c
install -d -o deploy -g deploy /srv/rakazo
```

From your own machine, check that `ssh deploy@<server-ip>` works **before** continuing. The
hardening step disables root and password logins.

## 3. Get the code onto the server

The repository is private, so give the server a read-only **deploy key**. As `deploy`:

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/github_hotelai -C "hotelai-server"
cat ~/.ssh/github_hotelai.pub
printf 'Host github.com\n  IdentityFile ~/.ssh/github_hotelai\n  IdentitiesOnly yes\n' >> ~/.ssh/config
```

In GitHub → `anujabbi/hotelai` → **Settings → Deploy keys → Add deploy key**, paste the public
key, and leave **Allow write access off**. Then:

```bash
git clone git@github.com:anujabbi/hotelai.git /srv/rakazo
cd /srv/rakazo
```

(`/srv/rakazo` is the path Rakazo's deploy and backup scripts expect by default.)

## 4. Harden the host

The script needs a real SSH session (`SSH_CONNECTION`), so run it over SSH, not from the provider's
web console. Keep the web console open in case SSH breaks:

```bash
ssh deploy@<server-ip>
cd /srv/rakazo
sudo --preserve-env=SSH_CONNECTION DEPLOY_USER=deploy bash infra/compose/harden-host.sh
sudo install -m 0644 infra/compose/docker-daemon.json /etc/docker/daemon.json
sudo systemctl restart docker
```

The script turns the firewall on with a **3-minute safety timer**: it prints a
`sudo --preserve-env=SSH_CONNECTION /usr/local/sbin/rakazo-firewall-change confirm <token>` line.
Within 3 minutes, open a **new** SSH session as `deploy` and run that line there. If you don't, the
firewall change is rolled back automatically (`sudo ufw status` shows `inactive`); just run the
script again.

On Ubuntu 24.04 the SSH service is `ssh.service`, but the script's fail2ban jail watches
`sshd.service`, so it never sees failed logins. Fix it once:

````bash
echo 'journalmatch = _SYSTEMD_UNIT=ssh.service + _COMM=sshd' | sudo tee -a /etc/fail2ban/jail.d/sshd.local
sudo systemctl restart fail2ban && sleep 5 && sudo fail2ban-client status sshd | grep "Journal matches"
``` Reboot once if a
kernel update was installed (`sudo reboot`).

## 5. Create the production settings

The server has no Node.js, so run the generator in a throwaway Node container:

```bash
cd /srv/rakazo
sudo docker run --rm -u "$(id -u):$(id -g)" -v "$PWD":/w -w /w node:24-alpine \
  node scripts/hotelai/gen-env.mjs --production \
  --host demo.yourcompany.com --allow you@yourcompany.com,prospect@example.com
````

This writes `.env` (mode 600) with fresh secrets, the public origins, **invite-only signup**
(`SIGNUP_ALLOWLIST`), bot computers off (`SANDBOX_PROVIDER=none`), and `NODE_ENV=production`. Then
add the model and email settings with `nano .env`:

```env
ANTHROPIC_API_KEY=...        # or OPENROUTER_API_KEY=...
EMAIL_PROVIDER=resend
EMAIL_API_KEY=...
EMAIL_FROM=HotelAI <no-reply@yourcompany.com>
```

Copy `ENCRYPTION_KEY` and `POSTGRES_PASSWORD` into your password manager. Without
`ENCRYPTION_KEY`, encrypted data (connector credentials, secrets) cannot be recovered from a backup.
Never commit `.env`.

## 6. First deploy

```bash
cd /srv/rakazo
sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml pull --ignore-buildable
sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml build --build-arg GIT_SHA="$(git rev-parse HEAD)"
sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml up -d --wait --pull never
curl --fail https://demo.yourcompany.com/health
```

The first build takes 10–20 minutes. Caddy gets the HTTPS certificate automatically once DNS
points at the server.

**Without a domain yet**, use `<ip-with-dashes>.sslip.io` as `--host` (for example
`209-38-131-92.sslip.io`): it resolves to the server and gets a real certificate.

**Accounts.** Allowlisted signup needs working email (step 5). Until email is configured, set
`SIGNUPS_ENABLED=false` in `.env` and create your account on the server; the password is typed into
your own SSH session and never stored in a file:

```bash
cd /srv/rakazo
read -r -p "Account email: " OWNER_EMAIL
read -r -s -p "Account password (at least 16 characters): " OWNER_PASSWORD; echo
export OWNER_EMAIL OWNER_PASSWORD
sudo -E docker compose --env-file .env -f infra/compose/docker-compose.prod.yml exec \
  -e OWNER_EMAIL -e OWNER_PASSWORD api node dist/cli/bootstrap-owner.js
unset OWNER_EMAIL OWNER_PASSWORD
```

Once email works, set `SIGNUPS_ENABLED=true` and invited people can sign up themselves.

To invite someone later, add their email to `SIGNUP_ALLOWLIST` in `.env` and run
`sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml up -d --wait --pull never`.

## 7. Backups

Install Rakazo's verified nightly backup (database dump plus app data, three copies kept in
`/var/backups/rakazo`):

```bash
cd /srv/rakazo
sudo install -m 755 infra/compose/backup-prod.sh /usr/local/sbin/rakazo-backup
sudo install -m 644 infra/systemd/rakazo-backup.service infra/systemd/rakazo-backup.timer /etc/systemd/system/
sudo install -d -m 700 /etc/rakazo
printf 'RAKAZO_DEPLOY_DIR=/srv/rakazo\n' | sudo tee /etc/rakazo/backup.env >/dev/null
sudo chmod 600 /etc/rakazo/backup.env
sudo systemctl daemon-reload && sudo systemctl enable --now rakazo-backup.timer
sudo systemctl start rakazo-backup.service && sudo journalctl -u rakazo-backup.service -n 20
```

Local backups don't survive losing the server. The provider's snapshots cover that for the demo;
for the pilot, also copy encrypted backups off-site (see `docs/self-host-backups.md`).

## 8. Updating to the latest `main`

Rakazo's deploy script does zero-downtime rollouts: it starts new containers beside the old ones,
waits for health and rolls back on failure. One-time setup:

```bash
printf 'RAKAZO_DEPLOY_DIR=/srv/rakazo\nRAKAZO_DEPLOY_IMAGE=\n' | sudo tee /etc/rakazo/deploy.env >/dev/null
sudo chmod 644 /etc/rakazo/deploy.env
```

(`RAKAZO_DEPLOY_IMAGE=` empty means "build on the server"; we don't publish images from CI yet.)
Then, for each deploy:

```bash
cd /srv/rakazo && bash infra/compose/deploy-main.sh
```

It deploys `origin/main`, so merge to `main` and push first. Migrations run before the new code
starts and must keep working with the previous release (see `AGENTS.md`).

## Troubleshooting

```bash
cd /srv/rakazo
sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml ps
sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml logs --tail 100 api worker web caddy
sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml exec api \
  node -e "fetch('http://127.0.0.1:3100/internal/health').then(r=>r.text()).then(console.log)"
```

## Automatic deploys

To deploy every green push to `main` automatically, set up CI/CD with [CICD.md](./CICD.md). It
replaces the manual update command in step 8.

## Before the pilot (real client data)

- [ ] Security pass on our diff: RLS on every new table, the `runAsSystem` call sites that touch our
  tables, secret leakage, SSRF (see the fork decision memo)
- [ ] Cross-tenant isolation tests pass; each hotel family is its own Organization and Space
- [ ] Outbound messaging tools always ask for approval (never auto-judged)
- [ ] Off-site encrypted backups, and one test restore onto a fresh server
- [ ] Separate server and domain from the demo; demo data never copied across
- [ ] Customer agreement covers data processing; franchise agreements allow sharing brand SOPs
- [ ] Monitoring/alerts (`docs/self-host-observability.md`) and an upgrade/rollback routine

## Pausing and restoring the demo server

A powered-off Droplet is still billed in full. To pause, snapshot it and delete it:

1. Pause CI deploys (from Ubuntu): `gh variable delete DEMO_SSH_HOST --env demo -R anujabbi/hotelai`
2. On the server: `sudo poweroff`. In DigitalOcean, check the Droplet shows **Off**.
3. Droplet → **Backups & Snapshots → Take Snapshot** (named like `hotelai-demo-YYYY-MM-DD`); wait
   until it shows a size.
4. Droplet → **Actions → Destroy**, leaving the snapshot **unchecked** so it is kept.

To restore:

1. **Create → Droplets → Choose an image → Snapshots** → the latest `hotelai-demo-…` snapshot. Same
   size (4 vCPU / 8 GB), SSH key `anuj-wsl`, weekly backups, name `hotelai-demo`. Note the new IP.
2. **Networking → Firewalls → `hotelai-web` → Droplets** → add `hotelai-demo`.
3. The SSH host key comes back unchanged, but the IP is new, so remove the old one locally:
   `ssh-keygen -R <old-ip>`, then `ssh deploy@<new-ip>`.
4. On the server, point the app at the new address (skip if a real domain's DNS was updated instead):

   ```bash
   cd /srv/rakazo
   OLD=<old-ip-with-dashes>.sslip.io NEW=<new-ip-with-dashes>.sslip.io
   sed -i "s/$OLD/$NEW/g" .env
   sudo docker compose --env-file .env -f infra/compose/docker-compose.prod.yml up -d --wait --pull never
   curl --fail "https://$NEW/health"
   ```

   Caddy gets a new certificate for the new address automatically.
5. Re-enable CI deploys (from Ubuntu):

   ```bash
   ssh-keyscan -t ed25519 <new-ip> 2>/dev/null | gh secret set DEMO_SSH_KNOWN_HOSTS --env demo -R anujabbi/hotelai
   gh variable set DEMO_SSH_HOST --env demo -R anujabbi/hotelai --body <new-ip>
   ```

Everything else (the deploy user, keys, firewall, backups timer, `.env` secrets, the database) is in
the snapshot. The first restore after a pause: Dec 17, 2026 snapshot `hotelai-demo-2026-12-17`
(old IP 209.38.131.92, old host `209-38-131-92.sslip.io`).

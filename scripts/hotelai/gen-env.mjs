#!/usr/bin/env node
// Creates .env from .env.example with fresh random secrets.
// Never overwrites an existing .env and never prints secret values.
//
// Local development (from the repo root):
//   node scripts/hotelai/gen-env.mjs [--port 5433]
// Production server (see docs/hotelai/DEPLOY.md):
//   node scripts/hotelai/gen-env.mjs --production --host app.example.com --allow you@example.com,client@example.com
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const arg = (name) => {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
};
const production = process.argv.includes("--production");
const port = arg("--port") ?? "5433";
const host = arg("--host");
const allow = arg("--allow");

if (existsSync(".env")) {
  console.error(".env already exists; leaving it untouched.");
  process.exit(1);
}
if (production && !(host && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host))) {
  console.error("--production needs --host <domain>, e.g. --host app.example.com");
  process.exit(1);
}
if (production && !allow) {
  console.error("--production needs --allow <comma-separated emails> for invite-only signup");
  process.exit(1);
}

const hex = (bytes) => randomBytes(bytes).toString("hex");
const pg = hex(16);
const app = hex(16);
const values = {
  POSTGRES_PASSWORD: pg,
  POSTGRES_APP_PASSWORD: app,
  DATABASE_URL: `postgres://rakazo_app:${app}@127.0.0.1:${port}/rakazo`,
  DATABASE_MIGRATION_URL: `postgres://rakazo:${pg}@127.0.0.1:${port}/rakazo`,
  BETTER_AUTH_SECRET: hex(32),
  ENCRYPTION_KEY: hex(32),
  SCREEN_PROXY_SECRET: hex(32),
  SANDBOX_SUPERVISOR_TOKEN: hex(32),
};

let env = readFileSync(".env.example", "utf8");
const set = (key, value) => {
  const pattern = new RegExp(`^#? ?${key}=.*$`, "m");
  env = pattern.test(env) ? env.replace(pattern, `${key}=${value}`) : `${env}\n${key}=${value}`;
};
for (const [key, value] of Object.entries(values)) {
  if (!new RegExp(`^${key}=`, "m").test(env)) throw new Error(`${key} not found in .env.example`);
  set(key, value);
}

if (production) {
  const origin = `https://${host}`;
  // The production Compose file builds its own database URLs from the passwords above.
  set("DATABASE_URL", "");
  set("DATABASE_MIGRATION_URL", "");
  const production = {
    NODE_ENV: "production",
    RAKAZO_HOST: host,
    BETTER_AUTH_URL: origin,
    WEB_ORIGIN: origin,
    API_URL: origin,
    // Invite-only: only these emails can create an account.
    SIGNUPS_ENABLED: "true",
    SIGNUP_ALLOWLIST: allow,
    // HotelAI bots read data and call APIs; they do not need their own computers.
    SANDBOX_PROVIDER: "none",
    AGENT_RUNTIME: "pi",
    WAKEUP_DRIVER: "graphile",
    DATA_DIR: "/data",
    RAKAZO_DEPLOY_DIR: "/srv/rakazo",
    RAKAZO_IMAGE_TAG: "local",
  };
  for (const [key, value] of Object.entries(production)) set(key, value);
} else {
  // Docker Desktop on the host (Windows/macOS) needs loopback control for sandboxes.
  set("SANDBOX_CONTROL_VIA_LOOPBACK", "true");
}

writeFileSync(".env", env, { mode: 0o600 });
console.log(`Wrote ${production ? "production " : ""}.env with generated secrets (not shown).`);
console.log(
  production
    ? "Next: add a model key and email settings to .env (docs/hotelai/DEPLOY.md, step 5)."
    : "Next: add OPENROUTER_API_KEY or connect a model during onboarding.",
);

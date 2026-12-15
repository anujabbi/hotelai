#!/usr/bin/env node
// Creates .env from .env.example with fresh random secrets for local development.
// Never overwrites an existing .env and never prints secret values.
// Usage (from the repo root): node scripts/hotelai/gen-env.mjs [--port 5433]
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const portArg = process.argv.indexOf("--port");
const port = portArg > -1 ? process.argv[portArg + 1] : "5433";

if (existsSync(".env")) {
  console.error(".env already exists; leaving it untouched.");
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
for (const [key, value] of Object.entries(values)) {
  const pattern = new RegExp(`^${key}=.*$`, "m");
  if (!pattern.test(env)) throw new Error(`${key} not found in .env.example`);
  env = env.replace(pattern, `${key}=${value}`);
}
// Docker Desktop on the host (Windows/macOS) needs loopback control for sandboxes.
env = env.replace(/^# SANDBOX_CONTROL_VIA_LOOPBACK=true$/m, "SANDBOX_CONTROL_VIA_LOOPBACK=true");

writeFileSync(".env", env, { mode: 0o600 });
console.log(`Wrote .env with ${Object.keys(values).length} generated values (not shown).`);
console.log("Next: add OPENROUTER_API_KEY or connect a model during onboarding.");

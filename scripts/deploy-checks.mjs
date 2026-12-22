// Checks for a production deploy. `build:production` runs them before the long
// build, and scripts/deploy.mjs again just before deploying.
import fs from "node:fs"

import { d1Query } from "./db/lib/d1.mjs"

// Build variables set on the ntu-mods Workers Builds project (production).
const REQUIRED = ["CLOUDFLARE_ACCOUNT_ID", "PUBLIC_POSTHOG_TOKEN"]
const OPTIONAL = {
  SKIP_DEPENDENCY_INSTALL: "dependencies are installed twice",
  POSTHOG_CLI_API_KEY: "source maps are not uploaded",
  POSTHOG_CLI_PROJECT_ID: "source maps are not uploaded",
  CLOUDFLARE_ZONE_ID: "the cache is not purged when data changes",
  CLOUDFLARE_PURGE_TOKEN: "the cache is not purged when data changes"
}

export function missingVariables(env) {
  return {
    required: REQUIRED.filter((name) => !env[name]),
    optional: Object.entries(OPTIONAL).filter(([name]) => !env[name])
  }
}

export function pendingMigrations(files, applied) {
  const done = new Set(applied)
  return files.filter((name) => name.endsWith(".sql") && !done.has(name)).sort()
}

/** Throws when the deploy should stop; only warns when it can still go ahead. */
export function runDeployChecks({
  env = process.env,
  files = fs.readdirSync("db/migrations"),
  query = d1Query
} = {}) {
  // A deploy from a laptop has none of these, so check them in Workers Builds only.
  if (env.WORKERS_CI === "1") {
    const { required, optional } = missingVariables(env)
    for (const [name, effect] of optional) {
      console.warn(`[Deploy] Build variable ${name} is not set: ${effect}.`)
    }
    if (required.length > 0) {
      throw new Error(`Missing Workers Builds variables: ${required.join(", ")}`)
    }
  }

  // Reads the table rather than `wrangler d1 migrations list`, which creates it.
  let applied
  try {
    applied = query("SELECT name FROM d1_migrations", { database: "ntu-mods" })
  } catch (error) {
    console.warn(
      "[Deploy] Could not check D1 migrations (the API token needs D1 read access):",
      error.message
    )
    return
  }
  const pending = pendingMigrations(
    files,
    applied.map((row) => row.name)
  )
  if (pending.length > 0) {
    throw new Error(
      `Production D1 is missing ${pending.join(", ")}. This writes to production, so ask first, then run: ` +
        "npx wrangler d1 migrations apply DB --remote"
    )
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    runDeployChecks()
  } catch (error) {
    console.error("[Deploy]", error.message)
    process.exit(1)
  }
}

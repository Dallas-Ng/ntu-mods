/**
 * Keep the local D1 that `astro dev` reads seeded and current.
 *
 *   node scripts/db/ensure-local.mjs            dev: seed, adopt or refresh only when needed
 *   node scripts/db/ensure-local.mjs --reseed   full rebuild (pnpm db:seed-local)
 *
 * The marker (.wrangler/state/v3/d1/.seeded) is JSON written only after a
 * successful seed, adoption or migration refresh; an interrupted reseed
 * leaves none, so the next run retries. It records:
 *
 *   v           marker format
 *   at          ISO time of the last seed/adopt/refresh
 *   migrations  sha256 over db/migrations/*.sql (sorted name + contents)
 *   config      sha256 of wrangler.jsonc, where the D1 binding lives
 *   data        sha256 of src/data/api when seeded, or null when the
 *               database was adopted with unrecorded provenance
 *
 * Marker vs state decides the action, under a lock at
 * .wrangler/state/v3/.seed-local.lock so that two concurrent starts (or a
 * start racing a manual reseed) produce one seed; the latecomer re-checks
 * the marker inside the lock and usually exits immediately:
 *
 *   no state directory            full seed
 *   state but no marker           adopt if offerings exist, else full seed
 *   marker, migrations/config     apply migrations; if the database then
 *   drifted                       fails validation, full seed
 *   fresh marker                  nothing
 *
 * A full seed is destructive beyond course data: walks, article views and
 * other local-only tables are reset. Data drift never triggers one
 * automatically; `pnpm dev` only warns and names the command.
 */

import { execFileSync } from "child_process"
import crypto from "crypto"
import fs from "fs"
import path from "path"
import { pathToFileURL } from "url"

import { d1Query } from "./lib/d1.mjs"
import { ROOT } from "./lib/derive.mjs"
import { hashDir } from "../hash-dir.mjs"

const D1_DIR = path.join(ROOT, ".wrangler/state/v3/d1")
const MARKER = path.join(D1_DIR, ".seeded")
const LOCK = path.join(ROOT, ".wrangler/state/v3/.seed-local.lock")
const MIGRATIONS_DIR = path.join(ROOT, "db/migrations")
const WRANGLER_CONFIG = path.join(ROOT, "wrangler.jsonc")
const DATA_DIR = path.join(ROOT, "src/data/api")

const MARKER_V = 1
const LOCK_STALE_MS = 15 * 60 * 1000
const LOCK_WAIT_MS = 180 * 1000

const sleep = (ms) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

function hashFile(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")
}

/** sha256 over the sorted migration filenames and contents: the set a fresh
 *  `wrangler d1 migrations apply` would run. */
export function hashMigrations(dir = MIGRATIONS_DIR) {
  const hash = crypto.createHash("sha256")
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    hash.update(name)
    hash.update(fs.readFileSync(path.join(dir, name)))
  }
  return hash.digest("hex")
}

/** A v1 marker object, or null for a missing, corrupt, legacy (pre-fingerprint
 *  timestamp) or future-format marker: all count as "no marker". */
export function parseMarker(text) {
  try {
    const marker = JSON.parse(text)
    return marker && marker.v === MARKER_V ? marker : null
  } catch {
    return null
  }
}

export function readMarker(file = MARKER) {
  try {
    return parseMarker(fs.readFileSync(file, "utf-8"))
  } catch (e) {
    if (e.code === "ENOENT") return null
    throw e
  }
}

export function writeMarker(file, fields, at = new Date().toISOString()) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify({ v: MARKER_V, at, ...fields })}\n`)
  fs.renameSync(tmp, file)
}

/** Fresh means the schema fingerprints match; the data fingerprint is
 *  deliberately not part of this, because data drift warns rather than acts. */
export function markerIsFresh(marker, hashes) {
  return (
    !!marker &&
    marker.migrations === hashes.migrations &&
    marker.config === hashes.config
  )
}

function pidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === "EPERM" // exists, but owned by another user
  }
}

/** Run fn while holding the seed lock. Not reentrant: nothing under fn may
 *  take the same lock. A holder that died, or held its lock past
 *  LOCK_STALE_MS, is stolen; a live recent holder is waited out. */
export function withSeedLock(
  file,
  fn,
  { now = Date.now, alive = pidAlive, log = console.log, tick = sleep } = {}
) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  for (let waited = 0; ; ) {
    try {
      const fd = fs.openSync(file, "wx")
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
      fs.closeSync(fd)
    } catch (e) {
      if (e.code !== "EEXIST") throw e
      let holder = null
      try {
        holder = JSON.parse(fs.readFileSync(file, "utf-8"))
      } catch {
        /* unreadable lock: steal it below */
      }
      if (holder && alive(holder.pid) && now() - Date.parse(holder.at) < LOCK_STALE_MS) {
        if (waited === 0) log(`Waiting for another local-D1 seed (pid ${holder.pid}) ...`)
        if (waited >= LOCK_WAIT_MS) {
          throw new Error(`Timed out after ${LOCK_WAIT_MS / 1000}s waiting for ${file}`)
        }
        tick(500)
        waited += 500
        continue
      }
      fs.rmSync(file, { force: true })
      continue
    }
    try {
      return fn()
    } finally {
      fs.rmSync(file, { force: true })
    }
  }
}

/** Cheap pre-check before paying for a wrangler query: does the state
 *  directory hold a database file with real data in it? Filename-agnostic,
 *  so it survives miniflare renaming its storage layout. */
function hasBigSqlite(dir) {
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch (e) {
    if (e.code === "ENOENT") return false
    throw e
  }
  return entries.some((entry) => {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return hasBigSqlite(file)
    return (
      entry.isFile() &&
      entry.name.endsWith(".sqlite") &&
      fs.statSync(file).size > 1_000_000
    )
  })
}

/** A local D1 worth keeping: the offerings table exists and has rows. */
function dbValid() {
  try {
    return Number(d1Query("SELECT COUNT(*) AS n FROM offerings", { local: true })[0]?.n) > 0
  } catch {
    return false
  }
}

const execStep = (cmd, args) => {
  execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" })
}

function applyMigrations() {
  try {
    execStep("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local"])
  } catch (e) {
    console.error(
      "Applying migrations to the local D1 failed. If it is from an " +
        "incompatible history, `pnpm db:seed-local` rebuilds it from scratch."
    )
    throw e
  }
}

/**
 * The full rebuild, previously the package.json chain: rebuild the
 * intermediate sqlite from src/data/api, wipe the local D1 state, re-apply
 * migrations and replay the whole database. The marker goes first, so a wipe
 * or step that fails partway can never leave one over damaged state, and is
 * written last, with the fingerprints of what was actually loaded.
 */
export function runFullSeed({ root = ROOT, run = execStep, mark = writeMarker, hashes } = {}) {
  if (!hashes) throw new Error("runFullSeed needs hashes")
  const d1Dir = path.join(root, ".wrangler/state/v3/d1")
  const marker = path.join(d1Dir, ".seeded")

  fs.rmSync(marker, { force: true })
  fs.rmSync(d1Dir, { recursive: true, force: true })
  run(process.execPath, ["scripts/db/sync-db.mjs", "--from", "json"])
  run(process.execPath, ["scripts/db/reseed-d1.mjs", "--max-stmt-bytes", "60000"])
  run("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local"])
  run("npx", ["wrangler", "d1", "execute", "DB", "--local", "--file", "db/out/full.sql"])
  mark(marker, hashes)
}

/**
 * Do what the local D1 needs, under the lock, and report the action:
 * "fresh" (nothing done), "adopted" (unmarked database validated and marked),
 * "refreshed" (migrations re-applied over a marked database) or "seeded"
 * (full rebuild). Every dependency is injectable for tests.
 */
export function ensureLocal({
  hashes,
  lockPath = LOCK,
  markerPath = MARKER,
  read = readMarker,
  write = writeMarker,
  hasLocalData = () => hasBigSqlite(D1_DIR),
  isValid = dbValid,
  migrate = applyMigrations,
  fullSeed = runFullSeed,
  log = console.log
}) {
  if (!hashes) throw new Error("ensureLocal needs hashes")
  if (hasLocalData() && markerIsFresh(read(markerPath), hashes)) return "fresh"

  return withSeedLock(
    lockPath,
    () => {
      // Re-check under the lock: a concurrent seed may have finished while we
      // were waiting for it.
      const marker = read(markerPath)
      if (hasLocalData() && markerIsFresh(marker, hashes)) return "fresh"

      if (!hasLocalData()) {
        fullSeed()
        return "seeded"
      }
      if (!marker) {
        if (!isValid()) {
          fullSeed()
          return "seeded"
        }
        migrate()
        // The database's data predates the marker, so record no fingerprint
        // for it; the provenance reminder in main() names the fix.
        write(markerPath, {
          migrations: hashes.migrations,
          config: hashes.config,
          data: null
        })
        log("Adopted the existing local D1 database (it had no seed marker).")
        return "adopted"
      }
      migrate()
      if (!isValid()) {
        // Migrations applied but the database still does not validate: the
        // config drift was probably a D1 identity change, and wrangler made a
        // new empty database. Rebuild it.
        fullSeed()
        return "seeded"
      }
      write(markerPath, {
        migrations: hashes.migrations,
        config: hashes.config,
        data: marker.data ?? null
      })
      return "refreshed"
    },
    { log }
  )
}

async function main() {
  const hashes = {
    migrations: hashMigrations(),
    config: hashFile(WRANGLER_CONFIG),
    data: await hashDir(DATA_DIR)
  }

  if (process.argv.includes("--reseed")) {
    withSeedLock(LOCK, () => {
      console.log("Rebuilding the local D1 from src/data/api ...")
      runFullSeed({ hashes })
    })
    return
  }

  const action = ensureLocal({ hashes })
  const seeded = readMarker()

  if (seeded?.data && seeded.data !== hashes.data) {
    console.warn(
      "Local D1 data is stale: src/data/api changed since it was seeded. " +
        "Run `pnpm db:seed-local` to rebuild it (stop the dev server first; " +
        "a rebuild resets local-only tables such as walks and article views)."
    )
  } else if (action !== "seeded" && seeded && seeded.data === null) {
    console.warn(
      "Local D1 provenance is unrecorded (adopted, or seeded before " +
        "fingerprints). `pnpm db:seed-local` rebuilds and records it."
    )
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href

if (invokedDirectly) await main()

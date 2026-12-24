import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import {
  ensureLocal,
  hashMigrations,
  markerIsFresh,
  parseMarker,
  readMarker,
  runFullSeed,
  withSeedLock,
  writeMarker
} from "../../scripts/db/ensure-local.mjs"

/**
 * Unit coverage for the local-D1 startup gate: the marker lifecycle, the seed
 * lock, the pipeline order and the adopt/refresh/seed decision table.
 * Everything that touches wrangler or the real state directory is injected, so
 * these tests never seed anything; the end-to-end path is exercised by running
 * `pnpm dev` in a fresh worktree.
 */

const hashes = {
  migrations: "aa".repeat(16),
  config: "bb".repeat(16),
  data: "cc".repeat(16)
}

let tmp = ""

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ensure-local-"))
})

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true })
})

describe("parseMarker", () => {
  it("parses a v1 marker", () => {
    expect(
      parseMarker('{"v":1,"at":"t","migrations":"a","config":"b","data":"c"}')
    ).toMatchObject({ v: 1, migrations: "a", config: "b", data: "c" })
  })

  it("treats legacy timestamps, junk and future formats as no marker", () => {
    expect(parseMarker("2026-12-23T11:04:40.815Z\n")).toBeNull()
    expect(parseMarker("not json at all")).toBeNull()
    expect(parseMarker('{"v":2,"migrations":"a"}')).toBeNull()
  })
})

describe("marker files", () => {
  it("round-trips through writeMarker and readMarker", () => {
    const file = path.join(tmp, "state", ".seeded")
    writeMarker(file, { migrations: "a", config: "b", data: "c" })
    expect(readMarker(file)).toEqual({
      v: 1,
      at: expect.any(String),
      migrations: "a",
      config: "b",
      data: "c"
    })
    expect(fs.existsSync(`${file}.tmp`)).toBe(false)
  })

  it("reads a missing marker as null", () => {
    expect(readMarker(path.join(tmp, "absent"))).toBeNull()
  })
})

describe("markerIsFresh", () => {
  it("is fresh only when the schema fingerprints match", () => {
    const marker = {
      v: 1,
      migrations: hashes.migrations,
      config: hashes.config
    }
    expect(markerIsFresh(marker, hashes)).toBe(true)
    expect(markerIsFresh(marker, { ...hashes, migrations: "zz" })).toBe(false)
    expect(markerIsFresh(marker, { ...hashes, config: "zz" })).toBe(false)
    expect(markerIsFresh(null, hashes)).toBe(false)
  })

  it("ignores the data fingerprint: staleness warns, it does not act", () => {
    const marker = { v: 1, ...hashes }
    expect(markerIsFresh({ ...marker, data: "old" }, hashes)).toBe(true)
  })
})

describe("hashMigrations", () => {
  it("changes when a migration is added or edited", () => {
    const dir = path.join(tmp, "migrations")
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, "0002_b.sql"), "B")
    const before = hashMigrations(dir)
    fs.writeFileSync(path.join(dir, "0001_a.sql"), "A")
    const afterAdd = hashMigrations(dir)
    expect(afterAdd).not.toBe(before)
    fs.writeFileSync(path.join(dir, "0001_a.sql"), "A2")
    expect(hashMigrations(dir)).not.toBe(afterAdd)
  })
})

describe("withSeedLock", () => {
  it("runs fn and releases the lock", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    expect(withSeedLock(lock, () => 7)).toBe(7)
    expect(fs.existsSync(lock)).toBe(false)
  })

  it("releases the lock when fn throws", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    expect(() =>
      withSeedLock(lock, () => {
        throw new Error("boom")
      })
    ).toThrow("boom")
    expect(fs.existsSync(lock)).toBe(false)
  })

  it("steals a lock whose holder is dead", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    fs.writeFileSync(
      lock,
      JSON.stringify({ pid: 999999999, at: new Date().toISOString() })
    )
    expect(withSeedLock(lock, () => "ok", { alive: () => false })).toBe("ok")
  })

  it("steals a lock that is too old, even if its pid looks alive", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    const start = Date.now()
    fs.writeFileSync(
      lock,
      JSON.stringify({ pid: 4242, at: new Date(start).toISOString() })
    )
    const now = () => start + 20 * 60 * 1000 // past LOCK_STALE_MS
    expect(withSeedLock(lock, () => "ok", { now, alive: () => true })).toBe(
      "ok"
    )
  })

  it("steals an unreadable lock", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    fs.writeFileSync(lock, "{not json")
    expect(withSeedLock(lock, () => "ok", { log: () => {} })).toBe("ok")
  })

  it("waits for a live holder and proceeds once it releases", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    fs.writeFileSync(
      lock,
      JSON.stringify({ pid: 4242, at: new Date().toISOString() })
    )
    let ticks = 0
    const tick = () => {
      ticks += 1
      if (ticks === 2) fs.rmSync(lock, { force: true })
    }
    expect(
      withSeedLock(lock, () => "ok", { alive: () => true, tick, log: () => {} })
    ).toBe("ok")
    expect(ticks).toBe(2)
  })

  it("gives up after LOCK_WAIT_MS", () => {
    const lock = path.join(tmp, ".seed-local.lock")
    fs.writeFileSync(
      lock,
      JSON.stringify({ pid: 4242, at: new Date().toISOString() })
    )
    expect(() =>
      withSeedLock(lock, () => "ok", {
        alive: () => true,
        tick: () => {},
        log: () => {}
      })
    ).toThrow(/Timed out/)
  })
})

describe("runFullSeed", () => {
  const recordCalls = (calls: string[]) => (cmd: string, args: string[]) =>
    calls.push(`${path.basename(cmd)} ${args.join(" ")}`)

  it("runs the pipeline in order, wipes state and marks last", () => {
    const calls: string[] = []
    const d1Dir = path.join(tmp, ".wrangler/state/v3/d1")
    fs.mkdirSync(path.join(d1Dir, "miniflare-D1DatabaseObject"), {
      recursive: true
    })
    fs.writeFileSync(path.join(d1Dir, ".seeded"), "legacy marker\n")
    fs.writeFileSync(
      path.join(d1Dir, "miniflare-D1DatabaseObject", "db.sqlite"),
      "old state"
    )

    runFullSeed({
      root: tmp,
      run: recordCalls(calls),
      mark: (file, fields) => {
        calls.push("mark")
        writeMarker(file, fields)
      },
      hashes
    })

    expect(calls).toEqual([
      "node scripts/db/sync-db.mjs --from json",
      "node scripts/db/reseed-d1.mjs --max-stmt-bytes 60000",
      "npx wrangler d1 migrations apply DB --local",
      "npx wrangler d1 execute DB --local --file db/out/full.sql",
      "mark"
    ])
    // The old state is gone and the marker carries what was actually loaded.
    expect(
      fs.existsSync(path.join(d1Dir, "miniflare-D1DatabaseObject", "db.sqlite"))
    ).toBe(false)
    expect(readMarker(path.join(d1Dir, ".seeded"))).toMatchObject(hashes)
  })

  it("unmarks before wiping, so a failed seed leaves no marker", () => {
    const d1Dir = path.join(tmp, ".wrangler/state/v3/d1")
    fs.mkdirSync(d1Dir, { recursive: true })
    fs.writeFileSync(path.join(d1Dir, ".seeded"), "legacy marker\n")

    expect(() =>
      runFullSeed({
        root: tmp,
        run: () => {
          throw new Error("sync-db failed")
        },
        mark: () => {
          throw new Error("mark must not run")
        },
        hashes
      })
    ).toThrow("sync-db failed")
    expect(fs.existsSync(path.join(d1Dir, ".seeded"))).toBe(false)
  })
})

describe("ensureLocal", () => {
  const setup = (overrides: Record<string, unknown> = {}) => {
    const markerPath = path.join(tmp, "d1", ".seeded")
    const lockPath = path.join(tmp, "seed-local.lock")
    const calls: string[] = []
    const state: {
      data: boolean
      valid: boolean
      marker: Record<string, unknown> | null
    } = { data: true, valid: true, marker: null }

    const deps = {
      hashes,
      lockPath,
      markerPath,
      read: () => state.marker,
      write: (_file: string, fields: Record<string, unknown>) => {
        calls.push("write")
        state.marker = { v: 1, at: "t", ...fields }
      },
      hasLocalData: () => state.data,
      isValid: () => {
        calls.push("validate")
        return state.valid
      },
      migrate: () => {
        calls.push("migrate")
      },
      fullSeed: () => {
        calls.push("seed")
        state.marker = { v: 1, at: "t", ...hashes }
      },
      log: () => {},
      ...overrides
    }
    return { deps, calls, state, markerPath, lockPath }
  }

  it("does nothing on a fresh marker, without taking the lock", () => {
    const { deps, calls, lockPath } = setup()
    deps.read = () => ({ v: 1, ...hashes })
    expect(ensureLocal(deps)).toBe("fresh")
    expect(calls).toEqual([])
    expect(fs.existsSync(lockPath)).toBe(false)
  })

  it("seeds from scratch when there is no state directory", () => {
    const { deps, calls, state } = setup()
    state.data = false
    expect(ensureLocal(deps)).toBe("seeded")
    expect(calls).toEqual(["seed"])
  })

  it("adopts an unmarked database that validates", () => {
    const { deps, calls, state } = setup()
    expect(ensureLocal(deps)).toBe("adopted")
    expect(calls).toEqual(["validate", "migrate", "write"])
    expect(state.marker).toMatchObject({
      data: null,
      migrations: hashes.migrations
    })
  })

  it("seeds when an unmarked database fails validation", () => {
    const { deps, calls, state } = setup()
    state.valid = false
    expect(ensureLocal(deps)).toBe("seeded")
    expect(calls).toEqual(["validate", "seed"])
  })

  it("seeds when a fresh marker points at missing state files", () => {
    const { deps, calls, state } = setup()
    deps.read = () => ({ v: 1, ...hashes })
    state.data = false
    expect(ensureLocal(deps)).toBe("seeded")
    expect(calls).toEqual(["seed"])
  })

  it("re-applies migrations on drift, preserving the data fingerprint", () => {
    const { deps, calls, state } = setup()
    state.marker = {
      v: 1,
      at: "t",
      migrations: "old",
      config: "old",
      data: "d0"
    }
    expect(ensureLocal(deps)).toBe("refreshed")
    expect(calls).toEqual(["migrate", "validate", "write"])
    expect(state.marker).toMatchObject({
      data: "d0",
      migrations: hashes.migrations
    })
  })

  it("seeds when migrations ran but the database still fails validation", () => {
    const { deps, calls, state } = setup()
    state.marker = {
      v: 1,
      at: "t",
      migrations: "old",
      config: "old",
      data: "d0"
    }
    state.valid = false
    expect(ensureLocal(deps)).toBe("seeded")
    expect(calls).toEqual(["migrate", "validate", "seed"])
  })

  it("re-checks under the lock, so a concurrent seed is not repeated", () => {
    const { deps, calls } = setup()
    let reads = 0
    deps.read = () => {
      reads += 1
      // Absent before the lock, current once the other finisher has marked.
      return reads === 1 ? null : { v: 1, ...hashes }
    }
    expect(ensureLocal(deps)).toBe("fresh")
    expect(reads).toBe(2)
    expect(calls).toEqual([])
  })
})

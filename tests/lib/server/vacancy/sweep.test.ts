import { readFileSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { inSlice } from "@/lib/vacancy/schedule"

import { withTestCalendar } from "../../../fixtures/calendar"

const { nextBreaker, readVacancyFeed, retryAfterMs, runVacancySweep } =
  await withTestCalendar(async () => ({
    ...(await import("@/lib/server/vacancy/feed")),
    ...(await import("@/lib/server/vacancy/sweep"))
  }))

// D1's surface over node:sqlite: enough for the sweep and the feed.
function d1(db: DatabaseSync): D1Database {
  const stmt = (sql: string, args: unknown[] = []): D1PreparedStatement => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async <T>() =>
      (db.prepare(sql).get(...(args as string[])) as T) ?? null,
    all: async <T>() => ({
      results: db.prepare(sql).all(...(args as string[])) as T[]
    }),
    run: async () => ({
      meta: {
        changes: Number(db.prepare(sql).run(...(args as string[])).changes)
      }
    })
  })
  return {
    prepare: (sql) => stmt(sql),
    batch: async (statements) => {
      for (const s of statements) await s.run()
      return []
    }
  }
}

// A morning in the registration window of that semester, a 10-minute cycle.
const NOW = Date.parse("2030-12-04T10:00:00+08:00")
const CODES = Array.from({ length: 40 }, (_, i) => `XX${1000 + i}`).filter(
  (code) => inSlice(code, NOW, 10)
)

const page = (indexes: Record<string, [number, number]>, sem = "2030 2") =>
  `<b>Check Vacancies, ${sem}</b><table>` +
  Object.entries(indexes)
    .map(([k, [v, w]]) => `<TR><TD>${k}</TD><TD>${v}</TD><TD>${w}</TD></TR>`)
    .join("") +
  "</table>"

let sqlite: DatabaseSync
let db: D1Database

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:")
  sqlite.exec(`
    CREATE TABLE semesters (sem TEXT PRIMARY KEY, sort_key INTEGER);
    CREATE TABLE offerings (code TEXT, sem TEXT);
    CREATE TABLE class_indexes (code TEXT, sem TEXT, index_key TEXT);
    INSERT INTO semesters VALUES ('2030_1', 20301), ('2030_2', 20302);
    INSERT INTO offerings VALUES ('XX1000', '2030_1'), ('XX1000', '2030_2');
  `)
  for (const code of Array.from({ length: 40 }, (_, i) => `XX${1000 + i}`))
    sqlite.exec(`INSERT INTO class_indexes VALUES ('${code}', '2030_2', '1')`)
  sqlite.exec(
    readFileSync(
      path.join(__dirname, "../../../../db/migrations/0005_vacancies.sql"),
      "utf8"
    )
  )
  db = d1(sqlite)
})

afterEach(() => sqlite.close())

const deps = (
  reply: (code: string) => Response | Promise<Response>,
  calls: string[] = []
) => ({
  db,
  // A fixed daytime clock, so the opening-hours check does not depend on when
  // the tests run. Tests that move time pass their own.
  clock: () => NOW,
  sleep: async () => {},
  random: () => 0.5,
  fetch: (async (_url: string, init: RequestInit) => {
    const code = String(init.body).replace("subj=", "")
    calls.push(code)
    return reply(code)
  }) as unknown as typeof fetch
})

const count = (table: string) =>
  (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number })
    .n

const d1Busy = (kind: "export" | "import" = "export") =>
  new Error(`D1_ERROR: Currently processing a long-running ${kind}.`)

function busyStatement(
  kind: "export" | "import" = "export"
): D1PreparedStatement {
  const stmt = {
    bind: () => stmt,
    first: async () => {
      throw d1Busy(kind)
    },
    all: async () => {
      throw d1Busy(kind)
    },
    run: async () => {
      throw d1Busy(kind)
    }
  }
  return stmt as D1PreparedStatement
}

describe("runVacancySweep", () => {
  it("reads only this minute's slice, one course at a time", async () => {
    expect(CODES.length).toBeGreaterThan(0)
    const calls: string[] = []
    const result = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] })), calls),
      NOW
    )
    expect(result).toMatchObject({ status: "done", sem: "2030_2" })
    expect([...calls].sort()).toEqual([...CODES].sort())
    expect(count("vacancy_latest")).toBe(CODES.length)
  })

  it("writes history only when the numbers change", async () => {
    let numbers: [number, number] = [5, 0]
    const reply = () => new Response(page({ "10001": numbers }))
    await runVacancySweep(deps(reply), NOW)
    expect(count("vacancy_history")).toBe(CODES.length)

    // Same numbers ten minutes later: newer `at`, no new history.
    await runVacancySweep(deps(reply), NOW + 10 * 60_000)
    expect(count("vacancy_history")).toBe(CODES.length)

    numbers = [4, 0]
    await runVacancySweep(deps(reply), NOW + 20 * 60_000)
    expect(count("vacancy_history")).toBe(CODES.length * 2)

    const feed = await readVacancyFeed(db, NOW + 20 * 60_000)
    expect(feed).toMatchObject({
      semester: "2030_2",
      mode: "registration",
      intervalMinutes: 10
    })
    expect(feed.courses[CODES[0]]).toEqual({
      at: NOW + 20 * 60_000,
      indexes: { "10001": [4, 0] }
    })
  })

  it("skips a malformed feed row while returning the valid rows", async () => {
    sqlite.exec(
      `INSERT INTO vacancy_latest VALUES ('2030_2', 'XX1000', ${NOW}, '{"10001":[5,0]}')`
    )
    sqlite.exec(
      `INSERT INTO vacancy_latest VALUES ('2030_2', 'XX1001', ${NOW}, '{not json')`
    )
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      const feed = await readVacancyFeed(db, NOW)
      expect(feed.semester).toBe("2030_2")
      expect(feed.courses).toEqual({
        XX1000: { at: NOW, indexes: { "10001": [5, 0] } }
      })
      expect(error).toHaveBeenCalled()
    } finally {
      error.mockRestore()
    }
  })

  it("reads only the newest semester's rows in a single query", async () => {
    sqlite.exec(
      `INSERT INTO vacancy_latest VALUES ('2030_1', 'XX0999', ${NOW - 60_000}, '{"10001":[9,9]}')`
    )
    sqlite.exec(
      `INSERT INTO vacancy_latest VALUES ('2030_2', 'XX1000', ${NOW}, '{"10001":[5,0]}')`
    )
    const queries: string[] = []
    const counted: D1Database = {
      ...db,
      prepare: (query) => {
        queries.push(query)
        return db.prepare(query)
      }
    }
    const feed = await readVacancyFeed(counted, NOW)
    expect(queries).toHaveLength(1)
    expect(feed).toEqual({
      semester: "2030_2",
      mode: "registration",
      intervalMinutes: 10,
      courses: { XX1000: { at: NOW, indexes: { "10001": [5, 0] } } }
    })
  })

  it("stops at the first error and trips the breaker after three", async () => {
    const calls: string[] = []
    const failing = deps(() => new Response("busy", { status: 503 }), calls)
    for (let run = 0; run < 3; run++) {
      const result = await runVacancySweep(failing, NOW + run * 10 * 60_000)
      expect(result).toMatchObject({ status: "stopped", reason: "http 503" })
    }
    expect(calls).toHaveLength(3)

    const paused = await runVacancySweep(failing, NOW + 30 * 60_000)
    expect(paused.status).toBe("paused")
    expect(calls).toHaveLength(3)
  })

  it("stops on a page it does not recognise", async () => {
    const result = await runVacancySweep(
      deps(() => new Response("<html>Please log in</html>")),
      NOW
    )
    expect(result.status).toBe("stopped")
    expect(count("vacancy_latest")).toBe(0)
  })

  it("stores nothing when NTU is on another semester, and checks hourly", async () => {
    const calls: string[] = []
    const other = deps(
      () => new Response(page({ "10001": [5, 0] }, "2031 1")),
      calls
    )
    const result = await runVacancySweep(other, NOW)
    expect(result.status).toBe("semester-mismatch")
    expect(result.alert).toBeUndefined()
    expect(count("vacancy_latest")).toBe(0)

    expect((await runVacancySweep(other, NOW + 59 * 60_000)).status).toBe(
      "paused"
    )
    expect(calls).toHaveLength(1)
    // Not a fault: the back-off counters are untouched.
    const breaker = sqlite
      .prepare("SELECT value FROM vacancy_state WHERE key = 'breaker'")
      .get() as { value: string }
    expect(JSON.parse(breaker.value)).toMatchObject({
      failures: 0,
      trips: 0,
      mismatches: 1
    })
  })

  it("alerts from the sixth hourly semester mismatch", async () => {
    const HOUR = 60 * 60_000
    const other = deps(() => new Response(page({ "10001": [5, 0] }, "2031 1")))
    for (let run = 0; run < 5; run++) {
      const result = await runVacancySweep(other, NOW + run * HOUR)
      expect(result.status).toBe("semester-mismatch")
      expect(result.alert).toBeUndefined()
    }
    const sixth = await runVacancySweep(other, NOW + 5 * HOUR)
    expect(sixth.status).toBe("semester-mismatch")
    expect(sixth.alert).toBe(
      "semester mismatch for 6 hours: ntu 2031_1, ours 2030_2"
    )
  })

  it("a clean run resets the mismatch count", async () => {
    const HOUR = 60 * 60_000
    const other = deps(() => new Response(page({ "10001": [5, 0] }, "2031 1")))
    for (let run = 0; run < 5; run++)
      await runVacancySweep(other, NOW + run * HOUR)

    const clean = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] }))),
      NOW + 5 * HOUR
    )
    expect(clean.status).toBe("done")

    const next = await runVacancySweep(other, NOW + 6 * HOUR)
    expect(next.status).toBe("semester-mismatch")
    expect(next.alert).toBeUndefined()
    const breaker = sqlite
      .prepare("SELECT value FROM vacancy_state WHERE key = 'breaker'")
      .get() as { value: string }
    expect(JSON.parse(breaker.value)).toMatchObject({ mismatches: 1 })
  })

  it("reads an old breaker row with no mismatch count", async () => {
    sqlite.exec(
      `INSERT INTO vacancy_state VALUES ('breaker', '{"failures":0,"trips":0,"pausedUntil":0}')`
    )
    const result = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] }, "2031 1"))),
      NOW
    )
    expect(result.status).toBe("semester-mismatch")
    expect(result.alert).toBeUndefined()
    const breaker = sqlite
      .prepare("SELECT value FROM vacancy_state WHERE key = 'breaker'")
      .get() as { value: string }
    expect(JSON.parse(breaker.value)).toMatchObject({ mismatches: 1 })
  })

  it("after a pause, the first failure pauses again for longer", async () => {
    const failing = deps(() => new Response("busy", { status: 503 }))
    for (let run = 0; run < 3; run++)
      await runVacancySweep(failing, NOW + run * 10 * 60_000)
    // First pause ends 30 min after the third run.
    const next = NOW + 20 * 60_000 + 31 * 60_000
    expect((await runVacancySweep(failing, next)).status).toBe("stopped")
    expect((await runVacancySweep(failing, next + 59 * 60_000)).status).toBe(
      "paused"
    )
  })

  it("honours NTU's Retry-After", async () => {
    const calls: string[] = []
    const limited = deps(
      () =>
        new Response("slow down", {
          status: 429,
          headers: { "Retry-After": "7200" }
        }),
      calls
    )
    expect((await runVacancySweep(limited, NOW)).status).toBe("stopped")
    // Paused at once, for at least the two hours asked.
    expect((await runVacancySweep(limited, NOW + 119 * 60_000)).status).toBe(
      "paused"
    )
    expect(calls).toHaveLength(1)
  })

  it("never runs two sweeps at once", async () => {
    sqlite.exec(`INSERT INTO vacancy_state VALUES ('lease', '${NOW + 60_000}')`)
    const calls: string[] = []
    const result = await runVacancySweep(
      deps(() => new Response(page({})), calls),
      NOW
    )
    expect(result.status).toBe("busy")
    expect(calls).toHaveLength(0)
  })

  it("takes an expired lease and releases it afterwards", async () => {
    sqlite.exec(`INSERT INTO vacancy_state VALUES ('lease', '1')`)
    const result = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] }))),
      NOW
    )
    expect(result.status).toBe("done")
    expect(
      sqlite.prepare("SELECT * FROM vacancy_state WHERE key = 'lease'").get()
    ).toBeUndefined()
  })

  it("spreads requests over 40 seconds, reply times included", async () => {
    let t = NOW
    const starts: number[] = []
    const result = await runVacancySweep(
      {
        ...deps(() => {
          starts.push(t - NOW)
          t += 300 // each reply takes 0.3s
          return new Response(page({ "10001": [5, 0] }))
        }),
        clock: () => t,
        sleep: async (ms: number) => {
          t += ms
        }
      },
      NOW
    )
    expect(result.status).toBe("done")
    expect(result.reason).toBeUndefined()
    expect(starts).toHaveLength(CODES.length)
    expect(Math.max(...starts)).toBeLessThan(40_000)
  })

  it("starts no request after 45 seconds, so a run never overlaps the next", async () => {
    // A large slice, so slow replies cannot all fit in the minute.
    for (let i = 0; i < 400; i++)
      sqlite.exec(`INSERT INTO class_indexes VALUES ('YY${i}', '2030_2', '1')`)
    let t = NOW
    const starts: number[] = []
    const result = await runVacancySweep(
      {
        ...deps(() => {
          starts.push(t - NOW)
          t += 4_900 // slow, but not slow enough to stop the run
          return new Response(page({ "10001": [5, 0] }))
        }),
        clock: () => t,
        sleep: async (ms: number) => {
          t += ms
        }
      },
      NOW
    )
    expect(result.status).toBe("done")
    expect(result.reason).toMatch(/^deadline, \d+ left/)
    expect(Math.max(...starts)).toBeLessThanOrEqual(45_000)
  })

  it("does not release a lease another run has taken since", async () => {
    const result = await runVacancySweep(
      deps(() => {
        // This run overran its lease and the next minute's run took it.
        sqlite.exec(
          "INSERT OR REPLACE INTO vacancy_state VALUES ('lease', 'next-run')"
        )
        return new Response(page({ "10001": [5, 0] }))
      }),
      NOW
    )
    expect(result.status).toBe("done")
    expect(
      sqlite
        .prepare("SELECT value FROM vacancy_state WHERE key = 'lease'")
        .get()
    ).toEqual({ value: "next-run" })
  })

  it("treats an unreadable breaker row as closed", async () => {
    sqlite.exec("INSERT INTO vacancy_state VALUES ('breaker', 'not json')")
    const result = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] }))),
      NOW
    )
    expect(result.status).toBe("done")
  })

  it("does not ask NTU while its page is closed for the night", async () => {
    const calls: string[] = []
    const result = await runVacancySweep(
      deps(() => new Response(page({})), calls),
      Date.parse("2030-12-04T23:00:00+08:00")
    )
    expect(result.status).toBe("closed")
    expect(calls).toHaveLength(0)
  })

  it("stops on time when a run crosses 10pm, keeping what it read", async () => {
    const start = Date.parse("2030-12-04T21:59:30+08:00")
    let t = start
    const calls: string[] = []
    const result = await runVacancySweep(
      {
        ...deps(() => {
          t += 1_000 // a quick reply
          return new Response(page({ "10001": [5, 0] }))
        }, calls),
        clock: () => t,
        // 9s between requests: the fourth would start after 10pm.
        sleep: async () => {
          t += 9_000
        }
      },
      start
    )
    expect(result.status).toBe("closed")
    expect(result.reason).toMatch(/^closing time, \d+ left for tomorrow$/)
    expect(calls).toHaveLength(3)
    expect(count("vacancy_latest")).toBe(3)
    const breaker = sqlite
      .prepare("SELECT value FROM vacancy_state WHERE key = 'breaker'")
      .get()
    expect(breaker).toBeUndefined()
  })

  it("stops at NTU's closed notice without counting a failure", async () => {
    const closed = readFileSync(
      path.join(__dirname, "../../vacancy/fixtures/closed.html"),
      "latin1"
    )
    for (let run = 0; run < 3; run++) {
      const result = await runVacancySweep(
        deps(() => new Response(closed)),
        NOW + run * 60_000
      )
      expect(result.status).toBe("closed")
    }
    const breaker = sqlite
      .prepare("SELECT value FROM vacancy_state WHERE key = 'breaker'")
      .get() as { value: string } | undefined
    expect(breaker).toBeUndefined()
  })

  it("does nothing outside the registration and term windows", async () => {
    const calls: string[] = []
    const result = await runVacancySweep(
      deps(() => new Response(page({})), calls),
      Date.parse("2031-05-01T10:00:00+08:00")
    )
    expect(result.status).toBe("off")
    expect(calls).toHaveLength(0)
  })

  it("retries the final write while D1 exports, then saves the readings", async () => {
    let attempts = 0
    const retryWaits: number[] = []
    let t = NOW
    const exporting: D1Database = {
      ...db,
      batch: async (statements) => {
        attempts++
        if (attempts <= 2) throw d1Busy()
        return db.batch(statements)
      }
    }
    const result = await runVacancySweep(
      {
        ...deps(() => new Response(page({ "10001": [5, 0] }))),
        db: exporting,
        clock: () => t,
        sleep: async (ms) => {
          if (attempts > 0) retryWaits.push(ms)
          t += ms
        }
      },
      NOW
    )
    expect(result).toMatchObject({ status: "done", sem: "2030_2" })
    expect(attempts).toBe(3)
    expect(retryWaits).toHaveLength(2)
    expect(count("vacancy_latest")).toBe(CODES.length)
    expect(count("vacancy_history")).toBe(CODES.length)
  })

  it("returns db-busy without throwing when D1 stays busy past the limit", async () => {
    let t = NOW
    const exporting: D1Database = {
      ...db,
      batch: async () => {
        throw d1Busy("import")
      }
    }
    const result = await runVacancySweep(
      {
        ...deps(() => new Response(page({ "10001": [5, 0] }))),
        db: exporting,
        clock: () => t,
        sleep: async (ms) => {
          t += ms
        }
      },
      NOW
    )
    expect(result.status).toBe("db-busy")
    expect(result.reason).toContain("long-running import")
    expect(t - NOW).toBeLessThanOrEqual(55_000)
  })

  it("returns db-busy when the first read fails during an export", async () => {
    const exporting: D1Database = {
      ...db,
      prepare: (query) =>
        query.startsWith("SELECT (") ? busyStatement() : db.prepare(query)
    }
    const result = await runVacancySweep(
      {
        ...deps(() => new Response(page({ "10001": [5, 0] }))),
        db: exporting
      },
      NOW
    )
    expect(result.status).toBe("db-busy")
    expect(result.reason).toContain("long-running export")
  })

  it("keeps the result when releasing the lease is blocked by an export", async () => {
    const exporting: D1Database = {
      ...db,
      prepare: (query) =>
        query.startsWith("DELETE FROM vacancy_state WHERE key = 'lease'")
          ? busyStatement()
          : db.prepare(query)
    }
    const result = await runVacancySweep(
      {
        ...deps(() => new Response(page({ "10001": [5, 0] }))),
        db: exporting
      },
      NOW
    )
    expect(result).toMatchObject({ status: "done", sem: "2030_2" })
    expect(count("vacancy_latest")).toBe(CODES.length)
    expect(
      sqlite
        .prepare("SELECT value FROM vacancy_state WHERE key = 'lease'")
        .get()
    ).toBeDefined()
  })

  it("lets the next minute's run start after an export blocked the release", async () => {
    let exporting = true
    let t = NOW
    const blocked: D1Database = {
      ...db,
      prepare: (query) =>
        exporting && query.startsWith("DELETE FROM vacancy_state")
          ? busyStatement()
          : db.prepare(query)
    }
    const run = (at: number) => {
      t = at
      return runVacancySweep(
        {
          ...deps(() => new Response(page({ "10001": [5, 0] }))),
          db: blocked,
          clock: () => t,
          sleep: async (ms) => {
            t += ms
          }
        },
        at
      )
    }
    expect((await run(NOW)).status).toBe("done")
    exporting = false
    expect((await run(NOW + 60_000)).status).toBe("done")
  })

  it("keeps why NTU stopped the run when the write stays blocked", async () => {
    let t = NOW
    const result = await runVacancySweep(
      {
        ...deps(() => new Response("", { status: 429 })),
        db: {
          ...db,
          batch: async () => {
            throw d1Busy()
          }
        },
        clock: () => t,
        sleep: async (ms) => {
          t += ms
        }
      },
      NOW
    )
    expect(result.status).toBe("db-busy")
    expect(result.reason).toContain("http 429")
  })

  it("rejects other D1 errors without retrying", async () => {
    let attempts = 0
    let retrySleeps = 0
    const broken: D1Database = {
      ...db,
      batch: async () => {
        attempts++
        throw new Error("D1_ERROR: no such table: vacancy_latest")
      }
    }
    await expect(
      runVacancySweep(
        {
          ...deps(() => new Response(page({ "10001": [5, 0] }))),
          db: broken,
          sleep: async () => {
            if (attempts > 0) retrySleeps++
          }
        },
        NOW
      )
    ).rejects.toThrow("no such table")
    expect(attempts).toBe(1)
    expect(retrySleeps).toBe(0)
  })
})

describe("nextBreaker", () => {
  it("trips after three failures, then on each failure, doubling up to eight hours", () => {
    let b = { failures: 0, trips: 0, pausedUntil: 0, mismatches: 0 }
    const pauses: number[] = []
    for (let i = 0; i < 50; i++) {
      b = nextBreaker(b, true, 0)
      if (b.pausedUntil) pauses.push(b.pausedUntil / 60_000)
    }
    expect(pauses.slice(0, 7)).toEqual([30, 60, 120, 240, 480, 480, 480])
    expect(pauses).toHaveLength(48)
    // The trip count stops growing once the cap is reached.
    expect(b.trips).toBe(5)
    expect(nextBreaker(b, false, 0)).toEqual({
      failures: 0,
      trips: 0,
      pausedUntil: 0,
      mismatches: 0
    })
  })

  it("leaves the mismatch count alone on failure", () => {
    const open = { failures: 2, trips: 0, pausedUntil: 0, mismatches: 3 }
    expect(nextBreaker(open, true, 0)).toMatchObject({
      failures: 0,
      trips: 1,
      mismatches: 3
    })
  })
})

describe("retryAfterMs", () => {
  it("reads seconds or an HTTP date", () => {
    expect(retryAfterMs(null, 0)).toBe(0)
    expect(retryAfterMs("120", 0)).toBe(120_000)
    const now = Date.parse("2026-12-04T00:00:00Z")
    expect(retryAfterMs("Fri, 04 Dec 2026 01:00:00 GMT", now)).toBe(3_600_000)
    expect(retryAfterMs("nonsense", now)).toBe(0)
    expect(retryAfterMs("0x1e", now)).toBe(0)
    expect(retryAfterMs("1e3", now)).toBe(0)
    expect(retryAfterMs("-5", now)).toBe(0)
  })
})

describe("nextBreaker with Retry-After", () => {
  const closed = { failures: 0, trips: 0, pausedUntil: 0, mismatches: 0 }
  const day = 24 * 60 * 60_000

  it("pauses for what NTU asked, capped at a day", () => {
    expect(nextBreaker(closed, true, 0, 2 * day).pausedUntil).toBe(day)
    expect(nextBreaker(closed, true, 0, 60_000).pausedUntil).toBe(30 * 60_000)
  })

  it("does not shrink the next pause after a long Retry-After", () => {
    const afterDay = nextBreaker(closed, true, 0, day)
    expect(nextBreaker(afterDay, true, 0).pausedUntil).toBe(8 * 60 * 60_000)
    const afterTwoHours = nextBreaker(closed, true, 0, 2 * 60 * 60_000)
    expect(nextBreaker(afterTwoHours, true, 0).pausedUntil).toBe(
      4 * 60 * 60_000
    )
  })
})

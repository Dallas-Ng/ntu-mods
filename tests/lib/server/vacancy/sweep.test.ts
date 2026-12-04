import { readFileSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { readVacancyFeed } from "@/lib/server/vacancy/feed"
import { nextBreaker, runVacancySweep } from "@/lib/server/vacancy/sweep"
import { inSlice } from "@/lib/vacancy/schedule"

// D1's surface over node:sqlite: enough for the sweep and the feed.
type Stmt = D1PreparedStatement & { run(): void }
function d1(db: DatabaseSync): D1Database {
  const stmt = (sql: string, args: unknown[] = []): Stmt => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    first: async <T>() =>
      (db.prepare(sql).get(...(args as string[])) as T) ?? null,
    all: async <T>() => ({
      results: db.prepare(sql).all(...(args as string[])) as T[]
    }),
    run: () => void db.prepare(sql).run(...(args as string[]))
  })
  return {
    prepare: (sql) => stmt(sql),
    batch: async (statements) => {
      for (const s of statements) (s as Stmt).run()
      return []
    }
  }
}

// 2026-12-04 10:00 SGT: registration for AY2026 Semester 2, a 10-minute cycle.
const NOW = Date.parse("2026-12-04T10:00:00+08:00")
const CODES = Array.from({ length: 40 }, (_, i) => `XX${1000 + i}`).filter(
  (code) => inSlice(code, NOW, 10)
)

const page = (indexes: Record<string, [number, number]>, sem = "2026 2") =>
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
    INSERT INTO semesters VALUES ('2026_1', 20261), ('2026_2', 20262);
    INSERT INTO offerings VALUES ('XX1000', '2026_1'), ('XX1000', '2026_2');
  `)
  for (const code of Array.from({ length: 40 }, (_, i) => `XX${1000 + i}`))
    sqlite.exec(`INSERT INTO class_indexes VALUES ('${code}', '2026_2', '1')`)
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

describe("runVacancySweep", () => {
  it("reads only this minute's slice, one course at a time", async () => {
    expect(CODES.length).toBeGreaterThan(0)
    const calls: string[] = []
    const result = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] })), calls),
      NOW
    )
    expect(result).toMatchObject({ status: "done", sem: "2026_2" })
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
      semester: "2026_2",
      mode: "registration",
      intervalMinutes: 10
    })
    expect(feed.courses[CODES[0]]).toEqual({
      at: NOW + 20 * 60_000,
      indexes: { "10001": [4, 0] }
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

  it("stores nothing when NTU is on another semester", async () => {
    const result = await runVacancySweep(
      deps(() => new Response(page({ "10001": [5, 0] }, "2027 1"))),
      NOW
    )
    expect(result.status).toBe("semester-mismatch")
    expect(count("vacancy_latest")).toBe(0)
    expect(count("vacancy_state")).toBe(0)
  })

  it("does nothing outside the registration and term windows", async () => {
    const calls: string[] = []
    const result = await runVacancySweep(
      deps(() => new Response(page({})), calls),
      Date.parse("2027-05-01T10:00:00+08:00")
    )
    expect(result.status).toBe("off")
    expect(calls).toHaveLength(0)
  })
})

describe("nextBreaker", () => {
  it("doubles the pause on each trip, up to eight hours", () => {
    let b = { failures: 0, trips: 0, pausedUntil: 0 }
    const pauses: number[] = []
    for (let i = 0; i < 18; i++) {
      b = nextBreaker(b, true, 0)
      if (b.failures === 0) pauses.push(b.pausedUntil / 60_000)
    }
    expect(pauses).toEqual([30, 60, 120, 240, 480, 480])
    expect(nextBreaker(b, false, 0)).toEqual({
      failures: 0,
      trips: 0,
      pausedUntil: 0
    })
  })
})

import { readFileSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { readVacancyHistory } from "@/lib/server/vacancy/history"

// D1's surface over node:sqlite, as in sweep.test.ts.
type Stmt = D1PreparedStatement
function d1(db: DatabaseSync): D1Database {
  const stmt = (sql: string, args: unknown[] = []): Stmt => ({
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
  return { prepare: (sql) => stmt(sql), batch: async () => [] }
}

let sqlite: DatabaseSync
let db: D1Database

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:")
  sqlite.exec(
    readFileSync(
      path.join(__dirname, "../../../../db/migrations/0005_vacancies.sql"),
      "utf8"
    )
  )
  db = d1(sqlite)
})

afterEach(() => sqlite.close())

const latest = (sem: string, at: number) =>
  sqlite
    .prepare("INSERT INTO vacancy_latest VALUES (?, 'SC2002', ?, '{}')")
    .run(sem, at)

const history = (
  sem: string,
  code: string,
  index: string,
  at: number,
  vacancies: number,
  waitlist = 0
) =>
  sqlite
    .prepare("INSERT INTO vacancy_history VALUES (?, ?, ?, ?, ?, ?)")
    .run(sem, code, index, at, vacancies, waitlist)

describe("readVacancyHistory", () => {
  it("returns this course's rows for the newest semester, oldest first", async () => {
    latest("2026_1", 100)
    latest("2026_2", 200)
    history("2026_2", "SC2002", "10204", 300, 0, 7)
    history("2026_2", "SC2002", "10204", 200, 5)
    history("2026_1", "SC2002", "10204", 100, 3)
    history("2026_2", "XX1000", "10204", 250, 0)

    const result = await readVacancyHistory(db, "SC2002")
    expect(result).toEqual({
      semester: "2026_2",
      rows: [
        { index: "10204", at: 200, vacancies: 5, waitlist: 0 },
        { index: "10204", at: 300, vacancies: 0, waitlist: 7 }
      ]
    })
  })

  it("returns an empty history for a course the sweep has not seen", async () => {
    latest("2026_2", 200)
    expect(await readVacancyHistory(db, "SC2002")).toEqual({
      semester: "2026_2",
      rows: []
    })
  })

  it("has no semester before the first sweep", async () => {
    expect(await readVacancyHistory(db, "SC2002")).toEqual({
      semester: null,
      rows: []
    })
  })

  it("returns nothing without a database", async () => {
    expect(await readVacancyHistory(undefined, "SC2002")).toEqual({
      semester: null,
      rows: []
    })
  })

  it("returns nothing when the table does not exist yet", async () => {
    const bare = d1(new DatabaseSync(":memory:"))
    expect(await readVacancyHistory(bare, "SC2002")).toEqual({
      semester: null,
      rows: []
    })
  })

  it("rethrows unexpected database errors", async () => {
    const broken = {
      prepare: () => ({
        bind: () => ({
          all: async () => {
            throw new Error("connection reset")
          }
        })
      })
    } as unknown as D1Database
    await expect(readVacancyHistory(broken, "SC2002")).rejects.toThrow(
      "connection reset"
    )
  })
})

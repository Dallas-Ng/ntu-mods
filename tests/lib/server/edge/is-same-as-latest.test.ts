import { readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  getLatestModuleSnapshot,
  getModuleIndexes,
  getModuleSnapshot
} from "@/lib/server/edge/get-module-snapshot"

afterEach(() => {
  delete env.DB
  vi.useRealTimers()
})

describe("historical snapshot canonical URL", () => {
  it("canonicalises equivalent historical offerings to the latest", async () => {
    const db = new DatabaseSync(":memory:")
    try {
      db.exec(
        readFileSync(
          new URL("../../../../db/migrations/0001_init.sql", import.meta.url),
          "utf8"
        )
      )
      db.exec(`
        INSERT INTO semesters (sem, code, year, semester, name, sort_key) VALUES
          ('2024_1', '2024;1', '2024', '1', 'AY2024 Semester 1', 20241),
          ('2025_1', '2025;1', '2025', '1', 'AY2025 Semester 1', 20251);
        INSERT INTO offerings (code, sem, title, description, au, grade_type) VALUES
          ('SC1001', '2024_1', 'Old title', NULL, '3', NULL),
          ('SC1001', '2025_1', 'Computing & Design', NULL, '3', NULL);
      `)
      const prepare = (sql: string) => ({
        first: async () => db.prepare(sql).get() ?? null,
        bind: (...args: string[]) => ({
          first: async () => db.prepare(sql).get(...args) ?? null,
          all: async () => ({ results: db.prepare(sql).all(...args) })
        })
      })
      env.DB = { prepare } as unknown as D1Database

      const changed = await getModuleSnapshot("SC1001", "2024", "1", false)
      expect(changed?.canonicalToLatest).toBe(false)

      db.exec(
        "UPDATE offerings SET title = 'Computing & DESIGN!' WHERE sem = '2024_1'"
      )
      const duplicate = await getModuleSnapshot("SC1001", "2024", "1", false)
      expect(duplicate?.canonicalToLatest).toBe(true)
      expect(duplicate?.isLatestOffering).toBe(false)

      const latest = await getModuleSnapshot("SC1001", "2025", "1", false)
      expect(latest?.canonicalToLatest).toBe(true)
      expect(latest?.isLatestOffering).toBe(true)
    } finally {
      db.close()
    }
  })

  it("re-reads the latest semester after ten minutes", async () => {
    const db = new DatabaseSync(":memory:")
    try {
      db.exec(
        readFileSync(
          new URL("../../../../db/migrations/0001_init.sql", import.meta.url),
          "utf8"
        )
      )
      db.exec(`
        INSERT INTO semesters (sem, code, year, semester, name, sort_key) VALUES
          ('2025_1', '2025;1', '2025', '1', 'AY2025 Semester 1', 20251);
        INSERT INTO offerings (code, sem, title, description, au, grade_type) VALUES
          ('SC1001', '2025_1', 'Computing & Design', NULL, '3', NULL);
      `)
      let latestQueries = 0
      const prepare = (sql: string) => {
        if (sql.includes("FROM semesters")) latestQueries++
        return {
          first: async () => db.prepare(sql).get() ?? null,
          bind: (...args: string[]) => ({
            first: async () => db.prepare(sql).get(...args) ?? null,
            all: async () => ({ results: db.prepare(sql).all(...args) })
          })
        }
      }
      env.DB = { prepare } as unknown as D1Database

      const realNow = Date.now()
      vi.useFakeTimers()
      // Start past any entry another test left behind.
      vi.setSystemTime(realNow + 11 * 60_000)
      await getModuleSnapshot("SC1001", "2025", "1", false)
      expect(latestQueries).toBe(1)

      vi.setSystemTime(realNow + 16 * 60_000)
      await getModuleSnapshot("SC1001", "2025", "1", false)
      expect(latestQueries).toBe(1)

      vi.setSystemTime(realNow + 23 * 60_000)
      await getModuleSnapshot("SC1001", "2025", "1", false)
      expect(latestQueries).toBe(2)
    } finally {
      db.close()
    }
  })
})

describe("batched snapshot and index reads", () => {
  it("reads latest snapshot and indexes in one batch via an unconstrained session", async () => {
    const db = new DatabaseSync(":memory:")
    try {
      db.exec(
        readFileSync(
          new URL("../../../../db/migrations/0001_init.sql", import.meta.url),
          "utf8"
        )
      )
      db.exec(`
        INSERT INTO semesters (sem, code, year, semester, name, sort_key) VALUES
          ('2024_1', '2024;1', '2024', '1', 'AY2024 Semester 1', 20241),
          ('2025_1', '2025;1', '2025', '1', 'AY2025 Semester 1', 20251);
        INSERT INTO offerings (code, sem, title, description, au, grade_type) VALUES
          ('SC1001', '2024_1', 'Old title', NULL, '3', NULL),
          ('SC1001', '2025_1', 'Computing & Design', NULL, '3', NULL),
          ('SC1002', '2024_1', 'Prereq module', NULL, '3', NULL),
          ('SC2101', '2025_1', 'Dependent module', NULL, '3', NULL);
        INSERT INTO class_indexes (code, sem, index_key) VALUES
          ('SC1001', '2025_1', '10001'),
          ('SC1001', '2025_1', '10002');
        INSERT INTO class_slots (code, sem, index_key, slot_no, type, grp, day, time, venue, remarks, duration) VALUES
          ('SC1001', '2025_1', '10001', 0, 'LEC', 'L1', 1, '0830-0920', 'LT1', '', 2);
        INSERT INTO prerequisites (code, sem, group_no, item_no, requires_code, raw_text) VALUES
          ('SC1001', '2025_1', 1, 1, 'SC1002', 'SC1002'),
          ('SC2101', '2025_1', 1, 1, 'SC1001', 'SC1001');
      `)
      const prepare = (sql: string) => {
        const make = (args: string[] = []) => ({
          first: async () => db.prepare(sql).get(...args) ?? null,
          all: async () => ({ results: db.prepare(sql).all(...args) }),
          bind: (...next: string[]) => make(next)
        })
        return make()
      }
      const batch = vi.fn(
        async (statements: Array<{ all: () => Promise<unknown> }>) =>
          Promise.all(statements.map((statement) => statement.all()))
      )
      const withSession = vi.fn(() => ({ prepare, batch }))
      env.DB = { prepare, withSession } as unknown as D1Database

      const snapshot = await getLatestModuleSnapshot("SC1001")
      expect(withSession).toHaveBeenCalledWith("first-unconstrained")
      expect(batch).toHaveBeenCalledTimes(1)
      expect(snapshot).toMatchObject({
        year: "2025",
        semester: "1",
        isCurrentOffering: true,
        isLatestOffering: true,
        otherSemesters: [{ year: "2024", semester: "1" }],
        related: [{ code: "SC2101", title: "Dependent module" }],
        knownCodes: ["SC1002", "SC2101"],
        prereqNode: {
          title: "Computing & Design",
          requires: ["SC1002"],
          requiredBy: ["SC2101"]
        }
      })
      expect(snapshot?.indexes["10001"][0]).toMatchObject({
        type: "LEC",
        venue: "LT1"
      })
      expect(snapshot?.indexes["10002"]).toEqual([])

      batch.mockClear()
      const indexes = await getModuleIndexes("SC1001", "2025", "1")
      expect(batch).toHaveBeenCalledTimes(1)
      expect(indexes?.["10001"][0]).toMatchObject({ type: "LEC", venue: "LT1" })
      expect(indexes?.["10002"]).toEqual([])
    } finally {
      db.close()
    }
  })
})

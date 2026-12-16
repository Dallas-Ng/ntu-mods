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
  it("uses db.batch for latest snapshot and module indexes", async () => {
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
          ('SC2101', '2025_1', 'Sibling module', NULL, '3', NULL);
        INSERT INTO class_indexes (code, sem, index_key) VALUES
          ('SC1001', '2025_1', '10001'),
          ('SC1001', '2025_1', '10002');
        INSERT INTO class_slots (code, sem, index_key, slot_no, type, grp, day, time, venue, remarks, duration) VALUES
          ('SC1001', '2025_1', '10001', 0, 'LEC', 'L1', 1, '0830-0920', 'LT1', '', 2);
        INSERT INTO prerequisites (code, sem, group_no, item_no, requires_code, raw_text) VALUES
          ('SC1001', '2025_1', 1, 1, 'SC1002', 'SC1002');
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
      env.DB = { prepare, batch } as unknown as D1Database

      const snapshot = await getLatestModuleSnapshot("SC1001")
      expect(batch).toHaveBeenCalledTimes(1)
      expect(batch.mock.calls[0][0]).toHaveLength(11)
      expect(snapshot?.moduleData.title).toBe("Computing & Design")
      expect(snapshot?.indexes["10001"][0]).toMatchObject({
        type: "LEC",
        venue: "LT1"
      })
      expect(snapshot?.indexes["10002"]).toEqual([])
      expect(snapshot?.exam).toBeNull()
      expect(snapshot?.isCurrentOffering).toBe(true)
      expect(snapshot?.isLatestOffering).toBe(true)
      expect(
        (snapshot as { canonicalToLatest?: boolean } | null)?.canonicalToLatest
      ).toBe(true)
      expect(snapshot?.year).toBe("2025")
      expect(snapshot?.semester).toBe("1")
      expect(snapshot?.otherSemesters).toEqual([
        { year: "2024", semester: "1" }
      ])
      expect(snapshot?.related).toEqual([
        { code: "SC2101", title: "Sibling module" }
      ])
      expect(snapshot?.knownCodes).toEqual(["SC1002"])
      expect(snapshot?.prereqNode).toEqual({
        title: "Computing & Design",
        requires: ["SC1002"],
        requiredBy: []
      })
      expect(snapshot?.prereqGraph["SC1002"]).toEqual({
        title: "Prereq module",
        requires: [],
        requiredBy: []
      })

      batch.mockClear()
      const indexes = await getModuleIndexes("SC1001", "2025", "1")
      expect(batch).toHaveBeenCalledTimes(1)
      expect(batch.mock.calls[0][0]).toHaveLength(2)
      expect(indexes?.["10001"][0]).toMatchObject({
        type: "LEC",
        venue: "LT1"
      })
      expect(indexes?.["10002"]).toEqual([])
    } finally {
      db.close()
    }
  })

  it("reads the latest snapshot through an unconstrained session in one batch", async () => {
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
          ('SC1001', '2025_1', 'Computing & Design', NULL, '3', NULL),
          ('SC1002', '2024_1', 'Prereq module', NULL, '3', NULL),
          ('SC2101', '2025_1', 'Dependent module', NULL, '3', NULL);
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
      const session = { prepare, batch }
      const withSession = vi.fn(() => session)
      env.DB = { prepare, withSession } as unknown as D1Database

      const snapshot = await getLatestModuleSnapshot("SC1001")
      expect(withSession).toHaveBeenCalledTimes(1)
      expect(withSession).toHaveBeenCalledWith("first-unconstrained")
      expect(batch).toHaveBeenCalledTimes(1)
      expect(batch.mock.calls[0][0]).toHaveLength(11)
      expect(snapshot?.prereqNode).toEqual({
        title: "Computing & Design",
        requires: ["SC1002"],
        requiredBy: ["SC2101"]
      })
      expect(snapshot?.knownCodes).toEqual(["SC1002", "SC2101"])
      expect(snapshot?.prereqGraph["SC1002"]).toEqual({
        title: "Prereq module",
        requires: [],
        requiredBy: []
      })
      expect(snapshot?.prereqGraph["SC2101"]).toEqual({
        title: "Dependent module",
        requires: [],
        requiredBy: []
      })
    } finally {
      db.close()
    }
  })
})

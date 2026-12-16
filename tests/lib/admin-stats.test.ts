import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { getCommandCenterStats } from "@/lib/server/admin/stats"

interface FakeDbOptions {
  counts?: Record<string, number>
  offeringsBySem?: Record<string, number>
  indexesBySem?: Record<string, number>
  semesters?: {
    sem: string
    name: string
    offerings: number
    indexes: number
    exams: number
    coursesLoadedAt: string | null
    examsLoadedAt: string | null
  }[]
  vacancyLatest?: { latestAt: number | null; coursesTracked: number }
  historyRows?: number
  vacancyState?: { key: string; value: string }[]
  topArticles?: { slug: string; views: number }[]
  fail?: boolean
}

function fakeDb(options: FakeDbOptions = {}) {
  const answer = (sql: string, params: unknown[]) => {
    if (options.fail) throw new Error("database unavailable")
    if (sql.includes("FROM vacancy_history")) {
      return [{ n: options.historyRows ?? 7 }]
    }
    const tableCount = /^SELECT COUNT\(\*\) AS n FROM (\w+)$/.exec(sql)
    if (tableCount) {
      return [{ n: options.counts?.[tableCount[1]] ?? 5 }]
    }
    if (sql.includes("FROM offerings WHERE sem")) {
      const sem = String(params[0])
      return [{ n: options.offeringsBySem?.[sem] ?? 3 }]
    }
    if (sql.includes("FROM class_indexes WHERE sem")) {
      const sem = String(params[0])
      return [{ n: options.indexesBySem?.[sem] ?? 2 }]
    }
    if (sql.includes("FROM semesters s")) {
      return (
        options.semesters ?? [
          {
            sem: "2026_2",
            name: "Acad Yr 2026 Semester 2",
            offerings: 3,
            indexes: 2,
            exams: 1,
            coursesLoadedAt: "2026-01-02T00:00:00.000Z",
            examsLoadedAt: null
          }
        ]
      )
    }
    if (sql.includes("FROM vacancy_latest")) {
      return [
        options.vacancyLatest ?? { latestAt: 1700000000000, coursesTracked: 4 }
      ]
    }
    if (sql.includes("FROM vacancy_state")) {
      return (
        options.vacancyState ?? [
          {
            key: "breaker",
            value: JSON.stringify({
              failures: 1,
              trips: 0,
              pausedUntil: 0,
              mismatches: 0
            })
          }
        ]
      )
    }
    if (sql.includes("FROM article_views")) {
      return options.topArticles ?? [{ slug: "sc1003", views: 42 }]
    }
    throw new Error(`Unexpected SQL: ${sql}`)
  }

  const prepare = (sql: string) => {
    let params: unknown[] = []
    const statement = {
      sql,
      get params() {
        return params
      },
      bind(...values: unknown[]) {
        params = values
        return statement
      },
      async first() {
        return answer(sql, params)[0] ?? null
      },
      async all() {
        return { results: answer(sql, params) }
      },
      async run() {
        return { meta: { changes: 1 } }
      }
    }
    return statement
  }

  return {
    prepare,
    async batch(statements: ReturnType<typeof prepare>[]) {
      return statements.map((s) => ({ results: answer(s.sql, s.params) }))
    }
  } as unknown as D1Database
}

function makeAssets(routes: Record<string, () => Response>) {
  const fetch = vi.fn(async (input: string | URL | Request) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    const handler = routes[new URL(url).pathname]
    return handler ? handler() : new Response("not found", { status: 404 })
  })
  return { fetch } as NonNullable<WorkerEnv["ASSETS"]>
}

const STATUS = {
  year: "2026",
  semester: "2",
  modules: 3,
  indexes: 2,
  exams: [{ year: "2026", semester: "2", count: 1 }],
  updated: "2026-01-02",
  categories: {}
}

function healthyAssets() {
  return makeAssets({
    "/data/api/status.json": () => Response.json(STATUS),
    "/data-version.json": () => Response.json({ version: "abc123" })
  })
}

afterEach(() => {
  const mutableEnv = env as unknown as Record<string, unknown>
  delete mutableEnv.DB
  delete mutableEnv.ASSETS
  delete mutableEnv.MCP_DISABLED
  delete mutableEnv.VACANCY_SWEEP_DISABLED
})

describe("getCommandCenterStats", () => {
  it("returns the full shape on the happy path", async () => {
    env.DB = fakeDb() as unknown as WorkerEnv["DB"]
    env.ASSETS = healthyAssets()

    const stats = await getCommandCenterStats("https://ntumods.test")

    expect(Date.parse(stats.generatedAt)).not.toBeNaN()
    expect(stats.tables).toEqual([
      { name: "semesters", rows: 5 },
      { name: "offerings", rows: 5 },
      { name: "class_indexes", rows: 5 },
      { name: "class_slots", rows: 5 },
      { name: "exams", rows: 5 },
      { name: "programmes", rows: 5 },
      { name: "prerequisites", rows: 5 },
      { name: "article_views", rows: 5 },
      { name: "walks", rows: 5 },
      { name: "vacancy_latest", rows: 5 },
      { name: "vacancy_history", rows: 7 }
    ])
    expect(stats.semesters).toEqual([
      {
        sem: "2026_2",
        name: "Acad Yr 2026 Semester 2",
        offerings: 3,
        indexes: 2,
        exams: 1,
        coursesLoadedAt: "2026-01-02T00:00:00.000Z",
        examsLoadedAt: null
      }
    ])
    expect(stats.build).toEqual({
      modules: 3,
      indexes: 2,
      year: "2026",
      semester: "2",
      updated: "2026-01-02"
    })
    expect(stats.dataVersion).toBe("abc123")
    expect(stats.drift).toEqual([
      { label: "Modules", build: 3, live: 3 },
      { label: "Indexes", build: 2, live: 2 }
    ])
    expect(stats.vacancy).toEqual({
      latestAt: 1700000000000,
      coursesTracked: 4,
      historyRows: 7,
      breaker: JSON.stringify({
        failures: 1,
        trips: 0,
        pausedUntil: 0,
        mismatches: 0
      }),
      leaseHeld: false
    })
    expect(stats.switches).toEqual({
      mcpDisabled: false,
      vacancySweepDisabled: false
    })
    expect(stats.topArticles).toEqual([{ slug: "sc1003", views: 42 }])
  })

  it("reports drift against the live counts and respects a held lease", async () => {
    env.DB = fakeDb({
      offeringsBySem: { "2026_2": 8 },
      indexesBySem: { "2026_2": 1 },
      vacancyState: [
        { key: "breaker", value: "raw" },
        { key: "lease", value: String(Date.now() + 60_000) }
      ]
    }) as unknown as WorkerEnv["DB"]
    env.ASSETS = healthyAssets()

    const stats = await getCommandCenterStats("https://ntumods.test")

    expect(stats.drift).toEqual([
      { label: "Modules", build: 3, live: 8 },
      { label: "Indexes", build: 2, live: 1 }
    ])
    expect(stats.vacancy).toMatchObject({ breaker: "raw", leaseHeld: true })
  })

  it("degrades every D1 section when the DB binding is missing", async () => {
    env.ASSETS = healthyAssets()

    const stats = await getCommandCenterStats("https://ntumods.test")

    expect(stats.tables).toEqual({ error: "D1 binding missing" })
    expect(stats.semesters).toEqual({ error: "D1 binding missing" })
    expect(stats.vacancy).toEqual({ error: "D1 binding missing" })
    expect(stats.topArticles).toEqual({ error: "D1 binding missing" })
    expect(stats.drift).toEqual([])
    expect(stats.build?.modules).toBe(3)
    expect(stats.dataVersion).toBe("abc123")
  })

  it("catches D1 errors per section without throwing", async () => {
    env.DB = fakeDb({ fail: true }) as unknown as WorkerEnv["DB"]
    env.ASSETS = healthyAssets()

    const stats = await getCommandCenterStats("https://ntumods.test")

    expect(stats.tables).toEqual({ error: "database unavailable" })
    expect(stats.semesters).toEqual({ error: "database unavailable" })
    expect(stats.vacancy).toEqual({ error: "database unavailable" })
    expect(stats.topArticles).toEqual({ error: "database unavailable" })
    expect(stats.drift).toEqual([])
  })

  it("returns null build and dataVersion and empty drift on asset 404s", async () => {
    env.DB = fakeDb() as unknown as WorkerEnv["DB"]
    env.ASSETS = makeAssets({})

    const stats = await getCommandCenterStats("https://ntumods.test")

    expect(stats.build).toBeNull()
    expect(stats.dataVersion).toBeNull()
    expect(stats.drift).toEqual([])
  })

  it("reflects the environment switches", async () => {
    env.ASSETS = healthyAssets()
    env.MCP_DISABLED = "1"
    env.VACANCY_SWEEP_DISABLED = "yes"

    const stats = await getCommandCenterStats("https://ntumods.test")

    expect(stats.switches).toEqual({
      mcpDisabled: true,
      vacancySweepDisabled: true
    })
  })
})

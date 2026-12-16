import { env } from "cloudflare:workers"

import type { DataStatus } from "@/components/nav/data-status"

export interface CommandCenterStats {
  generatedAt: string
  tables: { name: string; rows: number }[] | { error: string }
  semesters:
    | {
        sem: string
        name: string
        offerings: number
        indexes: number
        exams: number
        coursesLoadedAt: string | null
        examsLoadedAt: string | null
      }[]
    | { error: string }
  build: {
    modules: number
    indexes: number
    year: string
    semester: string
    updated: string | null
  } | null
  dataVersion: string | null
  drift: { label: string; build: number; live: number }[]
  vacancy:
    | {
        latestAt: number | null
        coursesTracked: number
        historyRows: number
        breaker: string | null
        leaseHeld: boolean
      }
    | { error: string }
  switches: { mcpDisabled: boolean; vacancySweepDisabled: boolean }
  topArticles: { slug: string; views: number }[] | { error: string }
}

const TABLES = [
  "semesters",
  "offerings",
  "class_indexes",
  "class_slots",
  "exams",
  "programmes",
  "prerequisites",
  "article_views",
  "walks",
  "vacancy_latest",
  "vacancy_history"
] as const

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

const dbOrError = (): D1Database | { error: string } =>
  env.DB ?? { error: "D1 binding missing" }

async function readAssetsJson<T>(
  origin: string,
  path: string
): Promise<T | null> {
  if (!env.ASSETS) return null
  try {
    const res = await env.ASSETS.fetch(`${origin}${path}`)
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function readTables(db: D1Database) {
  const results = await db.batch(
    TABLES.map((name) => db.prepare(`SELECT COUNT(*) AS n FROM ${name}`))
  )
  return TABLES.map((name, i) => ({
    name,
    rows: Number(
      (results[i]?.results?.[0] as { n?: number } | undefined)?.n ?? 0
    )
  }))
}

async function readSemesters(db: D1Database) {
  const { results = [] } = await db
    .prepare(
      `SELECT s.sem, s.name,
        (SELECT COUNT(*) FROM offerings o WHERE o.sem = s.sem) AS offerings,
        (SELECT COUNT(*) FROM class_indexes ci WHERE ci.sem = s.sem) AS indexes,
        (SELECT COUNT(*) FROM exams e WHERE e.sem = s.sem) AS exams,
        (SELECT loaded_at FROM loads l
          WHERE l.sem = s.sem AND l.scope = 'courses') AS coursesLoadedAt,
        (SELECT loaded_at FROM loads l
          WHERE l.sem = s.sem AND l.scope = 'exams') AS examsLoadedAt
      FROM semesters s
      ORDER BY s.sort_key DESC
      LIMIT 6`
    )
    .all<{
      sem: string
      name: string
      offerings: number
      indexes: number
      exams: number
      coursesLoadedAt: string | null
      examsLoadedAt: string | null
    }>()
  return results
}

async function readDrift(
  db: D1Database,
  build: NonNullable<CommandCenterStats["build"]>
) {
  const sem = `${build.year}_${build.semester}`
  const results = await db.batch([
    db.prepare("SELECT COUNT(*) AS n FROM offerings WHERE sem = ?1").bind(sem),
    db
      .prepare("SELECT COUNT(*) AS n FROM class_indexes WHERE sem = ?1")
      .bind(sem)
  ])
  const liveOfferings = Number(
    (results[0]?.results?.[0] as { n?: number } | undefined)?.n ?? 0
  )
  const liveIndexes = Number(
    (results[1]?.results?.[0] as { n?: number } | undefined)?.n ?? 0
  )
  return [
    { label: "Modules", build: build.modules, live: liveOfferings },
    { label: "Indexes", build: build.indexes, live: liveIndexes }
  ]
}

async function readVacancy(db: D1Database) {
  const results = await db.batch([
    db.prepare(
      "SELECT MAX(at) AS latestAt, COUNT(*) AS coursesTracked FROM vacancy_latest"
    ),
    db.prepare("SELECT COUNT(*) AS n FROM vacancy_history"),
    db.prepare(
      "SELECT key, value FROM vacancy_state WHERE key IN ('breaker', 'lease')"
    )
  ])
  const latest = (results[0]?.results?.[0] ?? {}) as {
    latestAt?: number | null
    coursesTracked?: number
  }
  const historyRows = Number(
    (results[1]?.results?.[0] as { n?: number } | undefined)?.n ?? 0
  )
  const stateRows = (results[2]?.results ?? []) as {
    key: string
    value: string
  }[]
  const breaker = stateRows.find((row) => row.key === "breaker")?.value ?? null
  const leaseValue = stateRows.find((row) => row.key === "lease")?.value
  const leaseExpiry = leaseValue === undefined ? NaN : Number(leaseValue)
  return {
    latestAt:
      latest.latestAt === null || latest.latestAt === undefined
        ? null
        : Number(latest.latestAt),
    coursesTracked: Number(latest.coursesTracked ?? 0),
    historyRows,
    breaker,
    leaseHeld: Number.isFinite(leaseExpiry) && leaseExpiry > Date.now()
  }
}

async function readTopArticles(db: D1Database) {
  const { results = [] } = await db
    .prepare(
      `SELECT slug, COUNT(*) AS views FROM article_views
        GROUP BY slug ORDER BY views DESC, slug ASC LIMIT 10`
    )
    .all<{ slug: string; views: number }>()
  return results.map((row) => ({ slug: row.slug, views: Number(row.views) }))
}

/** `origin` is the request's, as for every other ASSETS read (known-codes.ts). */
export async function getCommandCenterStats(
  origin: string
): Promise<CommandCenterStats> {
  const generatedAt = new Date().toISOString()
  const switches = {
    mcpDisabled: Boolean(env.MCP_DISABLED),
    vacancySweepDisabled: Boolean(env.VACANCY_SWEEP_DISABLED)
  }

  const [tables, semesters, build, dataVersion, vacancy, topArticles] =
    await Promise.all([
      (async () => {
        const db = dbOrError()
        if ("error" in db) return db
        try {
          return await readTables(db)
        } catch (error) {
          return { error: errorMessage(error) }
        }
      })(),
      (async () => {
        const db = dbOrError()
        if ("error" in db) return db
        try {
          return await readSemesters(db)
        } catch (error) {
          return { error: errorMessage(error) }
        }
      })(),
      (async () => {
        const status = await readAssetsJson<DataStatus>(
          origin,
          "/data/api/status.json"
        )
        if (!status) return null
        return {
          modules: Number(status.modules),
          indexes: Number(status.indexes),
          year: status.year,
          semester: status.semester,
          updated: status.updated ?? null
        }
      })(),
      (async () => {
        const file = await readAssetsJson<{ version?: string }>(
          origin,
          "/data-version.json"
        )
        return file?.version ?? null
      })(),
      (async () => {
        const db = dbOrError()
        if ("error" in db) return db
        try {
          return await readVacancy(db)
        } catch (error) {
          return { error: errorMessage(error) }
        }
      })(),
      (async () => {
        const db = dbOrError()
        if ("error" in db) return db
        try {
          return await readTopArticles(db)
        } catch (error) {
          return { error: errorMessage(error) }
        }
      })()
    ])

  let drift: CommandCenterStats["drift"] = []
  if (build && env.DB) {
    try {
      drift = await readDrift(env.DB, build)
    } catch {
      drift = []
    }
  }

  return {
    generatedAt,
    tables,
    semesters,
    build,
    dataVersion,
    drift,
    vacancy,
    switches,
    topArticles
  }
}

import { env } from "cloudflare:workers"
export interface CommandCenterStats {
  d1:
    | {
        semesters: {
          sem: string
          name: string
          offerings: number
          indexes: number
          exams: number
          coursesLoadedAt: string | null
          examsLoadedAt: string | null
        }[]
        tables: { name: string; rows: number }[]
        vacancy: {
          latestAt: number | null
          courses: number
          historyRows: number
          breaker: string | null
          leaseHeld: boolean
        }
        articles: { slug: string; views: number }[]
      }
    | { error: string }
  build: {
    sem: string
    modules: number
    indexes: number
    updated: string | null
  } | null
  dataVersion: string | null
  switches: { mcpDisabled: boolean; vacancySweepDisabled: boolean }
}
type Semester = {
  sem: string
  name: string
  sort_key: number
  offerings: number
  indexes: number
  exams: number
  coursesLoadedAt: string | null
  examsLoadedAt: string | null
}
type LoadRow = {
  sem: string
  name: string
  sort_key: number
  scope: string
  loaded_at: string
  row_counts: string | null
}
const CACHE_MS = 60_000
const KEYS = [
  "offerings",
  "offering_programmes",
  "class_indexes",
  "class_slots",
  "prerequisites",
  "exams"
]
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
let cache: [string, number, CommandCenterStats] | null = null
function parseCounts(raw: unknown): Record<string, number> {
  if (typeof raw !== "string") return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {}
    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [key, num(value)])
    )
  } catch {
    return {}
  }
}
async function readAssets<T>(origin: string, path: string): Promise<T | null> {
  if (!env.ASSETS) return null
  try {
    const res = await env.ASSETS.fetch(`${origin}${path}`)
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}
async function readD1(): Promise<CommandCenterStats["d1"]> {
  const db = env.DB
  if (!db) return { error: "D1 binding missing" }
  try {
    const results = await db.batch([
      db.prepare(
        "SELECT l.sem, s.name, s.sort_key, l.scope, l.loaded_at, l.row_counts FROM loads l JOIN semesters s ON s.sem = l.sem"
      ),
      db.prepare("SELECT COUNT(*) AS n FROM semesters"),
      db.prepare(
        "SELECT (SELECT COUNT(*) FROM article_views) AS article_views, (SELECT COUNT(*) FROM walks) AS walks, (SELECT COUNT(*) FROM vacancy_history) AS vacancy_history, (SELECT COUNT(*) FROM vacancy_latest) AS vacancy_latest, (SELECT MAX(at) FROM vacancy_latest) AS latest_at"
      ),
      db.prepare(
        "SELECT key, value FROM vacancy_state WHERE key IN ('breaker','lease')"
      ),
      db.prepare(
        "SELECT slug, COUNT(*) AS views FROM article_views GROUP BY slug ORDER BY views DESC, slug LIMIT 5"
      )
    ])
    const rows = <T>(index: number) => (results[index]?.results ?? []) as T[]
    const sems = new Map<string, Semester>()
    const sums = new Map(KEYS.map((key) => [key, 0]))
    for (const load of rows<LoadRow>(0)) {
      const counts = parseCounts(load.row_counts)
      for (const [key, value] of Object.entries(counts))
        sums.set(key, (sums.get(key) ?? 0) + value)
      const sem = sems.get(load.sem) ?? {
        sem: load.sem,
        name: load.name,
        sort_key: load.sort_key,
        offerings: 0,
        indexes: 0,
        exams: 0,
        coursesLoadedAt: null,
        examsLoadedAt: null
      }
      sems.set(load.sem, sem)
      if (load.scope === "courses") {
        sem.offerings = counts.offerings ?? 0
        sem.indexes = counts.class_indexes ?? 0
        sem.coursesLoadedAt = load.loaded_at
      } else if (load.scope === "exams") {
        sem.exams = counts.exams ?? 0
        sem.examsLoadedAt = load.loaded_at
      }
    }
    const semesters = [...sems.values()]
      .sort((a, b) => b.sort_key - a.sort_key)
      .slice(0, 6)
      .map(({ sort_key: _, ...rest }) => rest)
    const live = rows<Record<string, unknown>>(2)[0] ?? {}
    const state = rows<{ key: string; value: string }>(3)
    const stateValue = (key: string) =>
      state.find((row) => row.key === key)?.value
    const lease = Number(stateValue("lease"))
    const liveKeys = [
      "article_views",
      "walks",
      "vacancy_history",
      "vacancy_latest"
    ]
    return {
      semesters,
      tables: [
        { name: "semesters", rows: num(rows<{ n: unknown }>(1)[0]?.n) },
        ...[...sums].map(([name, count]) => ({ name, rows: count })),
        ...liveKeys.map((name) => ({ name, rows: num(live[name]) }))
      ],
      vacancy: {
        latestAt: live.latest_at == null ? null : num(live.latest_at),
        courses: num(live.vacancy_latest),
        historyRows: num(live.vacancy_history),
        breaker: stateValue("breaker") ?? null,
        leaseHeld: Number.isFinite(lease) && lease > Date.now()
      },
      articles: rows<{ slug: string; views: unknown }>(4).map((row) => ({
        slug: row.slug,
        views: num(row.views)
      }))
    }
  } catch (error) {
    return { error: msg(error) }
  }
}
export async function getCommandCenterStats(
  origin: string
): Promise<CommandCenterStats> {
  const now = Date.now()
  if (
    cache &&
    cache[0] === origin &&
    now >= cache[1] &&
    now - cache[1] < CACHE_MS
  )
    return cache[2]
  const [d1, status, version] = await Promise.all([
    readD1(),
    readAssets<{
      year: string
      semester: string
      modules: number
      indexes: number
      updated?: string | null
    }>(origin, "/data/api/status.json"),
    readAssets<{ version?: string }>(origin, "/data-version.json")
  ])
  const value: CommandCenterStats = {
    d1,
    build: status
      ? {
          sem: `${status.year}_${status.semester}`,
          modules: num(status.modules),
          indexes: num(status.indexes),
          updated: status.updated ?? null
        }
      : null,
    dataVersion: typeof version?.version === "string" ? version.version : null,
    switches: {
      mcpDisabled: Boolean(env.MCP_DISABLED),
      vacancySweepDisabled: Boolean(env.VACANCY_SWEEP_DISABLED)
    }
  }
  cache = [origin, now, value]
  return value
}

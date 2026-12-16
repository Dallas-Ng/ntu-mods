import type { VacancyFeed } from "@/lib/vacancy/feed"
import type { VacancyCounts } from "@/lib/vacancy/parse"
import { VACANCY_INTERVAL_MINUTES, vacancyMode } from "@/lib/vacancy/schedule"

const FEED_SQL =
  "SELECT sem, code, at, data FROM vacancy_latest WHERE sem = (SELECT sem FROM vacancy_latest ORDER BY at DESC LIMIT 1)"

const emptyFeed = (): VacancyFeed => ({
  semester: null,
  mode: "off",
  intervalMinutes: 0,
  courses: {}
})

function readSession(db: D1Database): D1Database {
  const candidate = db as D1Database & {
    withSession?: (constraint: string) => D1Database
  }
  return typeof candidate.withSession === "function"
    ? candidate.withSession("first-unconstrained")
    : db
}

/** Every course's newest reading for the semester the sweep last read. */
export async function readVacancyFeed(
  db: D1Database | undefined,
  now: number
): Promise<VacancyFeed> {
  if (!db) return emptyFeed()

  const session = readSession(db)
  let results: { sem: string; code: string; at: number; data: string }[]
  try {
    const response = await session
      .prepare(FEED_SQL)
      .all<{ sem: string; code: string; at: number; data: string }>()
    results = response.results ?? []
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes("no such table")) return emptyFeed()
    throw error
  }
  if (results.length === 0) return emptyFeed()

  const sem = results[0].sem
  const mode = vacancyMode(now, sem)
  const courses: VacancyFeed["courses"] = {}
  for (const row of results) {
    try {
      courses[row.code] = {
        at: row.at,
        indexes: JSON.parse(row.data) as Record<string, VacancyCounts>
      }
    } catch (error) {
      console.error(`[vacancy] skipping malformed feed row ${row.code}`, error)
    }
  }
  return {
    semester: sem,
    mode,
    intervalMinutes: VACANCY_INTERVAL_MINUTES[mode],
    courses
  }
}

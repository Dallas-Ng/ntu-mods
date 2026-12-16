import type { VacancyFeed } from "@/lib/vacancy/feed"
import type { VacancyCounts } from "@/lib/vacancy/parse"
import { VACANCY_INTERVAL_MINUTES, vacancyMode } from "@/lib/vacancy/schedule"

const NEWEST_SEM_SQL = "SELECT sem FROM vacancy_latest ORDER BY at DESC LIMIT 1"
const ROWS_SQL = "SELECT code, at, data FROM vacancy_latest WHERE sem = ?1"

/** Every course's newest reading for the semester the sweep last read. */
export async function readVacancyFeed(
  db: D1Database | undefined,
  now: number
): Promise<VacancyFeed> {
  const newest = db
    ? await db
        .prepare(NEWEST_SEM_SQL)
        .first<{ sem: string }>()
        .catch(() => null)
    : null
  if (!db || !newest)
    return { semester: null, mode: "off", intervalMinutes: 0, courses: {} }

  const { results = [] } = await db
    .prepare(ROWS_SQL)
    .bind(newest.sem)
    .all<{ code: string; at: number; data: string }>()
  const mode = vacancyMode(now, newest.sem)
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
    semester: newest.sem,
    mode,
    intervalMinutes: VACANCY_INTERVAL_MINUTES[mode],
    courses
  }
}

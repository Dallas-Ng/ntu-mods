import type { HistoryRow } from "@/lib/vacancy/history"

const NEWEST_SEM_SQL = "SELECT sem FROM vacancy_latest ORDER BY at DESC LIMIT 1"
const ROWS_SQL =
  "SELECT index_key, at, vacancies, waitlist FROM vacancy_history WHERE sem = ?1 AND code = ?2 ORDER BY at"

/**
 * One course's demand history for the semester the sweep last read, oldest
 * reading first. `semester` is null when there is no database or no sweep has
 * run yet.
 */
export async function readVacancyHistory(
  db: D1Database | undefined,
  code: string
): Promise<{ semester: string | null; rows: HistoryRow[] }> {
  const newest = db
    ? await db
        .prepare(NEWEST_SEM_SQL)
        .first<{ sem: string }>()
        .catch(() => null)
    : null
  if (!db || !newest) return { semester: null, rows: [] }

  const { results = [] } = await db
    .prepare(ROWS_SQL)
    .bind(newest.sem, code)
    .all<{
      index_key: string
      at: number
      vacancies: number
      waitlist: number
    }>()
    .catch(() => ({ results: [] }))
  return {
    semester: newest.sem,
    rows: results.map((row) => ({
      index: row.index_key,
      at: row.at,
      vacancies: row.vacancies,
      waitlist: row.waitlist
    }))
  }
}

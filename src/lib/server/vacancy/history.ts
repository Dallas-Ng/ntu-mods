import type { HistoryRow } from "@/lib/vacancy/history"

const NEWEST_SEM_SQL = "SELECT sem FROM vacancy_latest ORDER BY at DESC LIMIT 1"
// Resolves the newest semester itself, so it runs alongside NEWEST_SEM_SQL
// instead of waiting for it.
const ROWS_SQL = `SELECT index_key, at, vacancies, waitlist FROM vacancy_history
  WHERE sem = (${NEWEST_SEM_SQL}) AND code = ?1 ORDER BY at`

/**
 * One course's demand history for the semester the sweep last read, oldest
 * reading first. `semester` is null when there is no database or no sweep has
 * run yet.
 */
export async function readVacancyHistory(
  db: D1Database | undefined,
  code: string
): Promise<{ semester: string | null; rows: HistoryRow[] }> {
  if (!db) return { semester: null, rows: [] }
  const [newest, { results = [] }] = await Promise.all([
    db
      .prepare(NEWEST_SEM_SQL)
      .first<{ sem: string }>()
      .catch(() => null),
    db
      .prepare(ROWS_SQL)
      .bind(code)
      .all<{
        index_key: string
        at: number
        vacancies: number
        waitlist: number
      }>()
      .catch(() => ({ results: [] }))
  ])
  if (!newest) return { semester: null, rows: [] }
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

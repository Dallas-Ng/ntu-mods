import type { HistoryRow } from "@/lib/vacancy/history"

// One query, one D1 round trip: the newest semester the sweep read, joined to
// this course's rows in it. With no rows the join still returns the semester
// once, with null columns.
const HISTORY_SQL = `WITH newest AS (
    SELECT sem FROM vacancy_latest ORDER BY at DESC LIMIT 1
  )
  SELECT newest.sem AS sem, h.index_key, h.at, h.vacancies, h.waitlist
    FROM newest
    LEFT JOIN vacancy_history h ON h.sem = newest.sem AND h.code = ?1
   ORDER BY h.at`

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
  let results: {
    sem: string
    index_key: string | null
    at: number | null
    vacancies: number | null
    waitlist: number | null
  }[]
  try {
    const response = await db.prepare(HISTORY_SQL).bind(code).all<{
      sem: string
      index_key: string | null
      at: number | null
      vacancies: number | null
      waitlist: number | null
    }>()
    results = response.results ?? []
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes("no such table")) return { semester: null, rows: [] }
    throw error
  }
  if (!results.length) return { semester: null, rows: [] }
  return {
    semester: results[0].sem,
    rows: results.flatMap((row) =>
      row.index_key === null || row.at === null
        ? []
        : [
            {
              index: row.index_key,
              at: row.at,
              vacancies: row.vacancies ?? 0,
              waitlist: row.waitlist ?? 0
            }
          ]
    )
  }
}

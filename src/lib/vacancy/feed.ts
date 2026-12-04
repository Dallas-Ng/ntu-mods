import type { VacancyCounts } from "./parse"
import type { VacancyMode } from "./schedule"

/** What /api/vacancies returns. */
export interface VacancyFeed {
  /** "2026_2", or null before the first sweep. */
  semester: string | null
  /** The cadence right now, for the "Updated" info text. */
  mode: VacancyMode
  intervalMinutes: number
  courses: Record<
    string,
    {
      /** When NTU was asked, epoch milliseconds. */
      at: number
      indexes: Record<string, VacancyCounts>
    }
  >
}

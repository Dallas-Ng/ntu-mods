import type { VacancyCounts } from "./parse"
import { VACANCY_INTERVAL_MINUTES } from "./schedule"

/**
 * "Updated just now", "Updated 4 min ago", "Updated 2 hr ago", "Updated 3 days
 * ago".
 */
export function updatedLabel(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (minutes < 1) return "Updated just now"
  if (minutes < 60) return `Updated ${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `Updated ${hours} hr ago`
  const days = Math.floor(hours / 24)
  return `Updated ${days} ${days === 1 ? "day" : "days"} ago`
}

/** The (i) beside "Updated": where the numbers come from and how fresh they are. */
export const VACANCY_INFO = `From NTU's public vacancy page. Refreshed every ${VACANCY_INTERVAL_MINUTES.registration} minutes during registration and add/drop, hourly during the semester, and paused outside term. STARS has the final say.`

/** "22 left" or "Full". */
export const vacancyLabel = ([vacancies]: VacancyCounts) =>
  vacancies > 0 ? `${vacancies} left` : "Full"

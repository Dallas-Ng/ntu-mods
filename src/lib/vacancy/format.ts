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
export const VACANCY_INFO = `From NTU's public vacancy page. Refreshed every ${VACANCY_INTERVAL_MINUTES.registration} minutes during registration and add/drop, hourly during the semester, and paused outside term. NTU's page is only open 9am to 10pm, so overnight these are the numbers from 10pm. STARS has the final say.`

/** One-sentence refresh cadence for compact UI and machine-facing copy. */
export const VACANCY_CADENCE_SHORT = `Refreshed every ${VACANCY_INTERVAL_MINUTES.registration} minutes during registration and add/drop, ${VACANCY_INTERVAL_MINUTES.term === 60 ? "hourly" : `every ${VACANCY_INTERVAL_MINUTES.term} minutes`} during the semester, and paused outside term.`

/** "22 left" or "Full". */
export const vacancyLabel = ([vacancies]: VacancyCounts) =>
  vacancies > 0 ? `${vacancies} left` : "Full"

/** Five or fewer vacancies counts as low. */
export const LOW_VACANCIES = 5

/** The tooltip's vacancies line: "4 left, almost full", "Full, 12 waiting". */
export function vacancyDescription([
  vacancies,
  waiting
]: VacancyCounts): string {
  if (vacancies === 0) return waiting > 0 ? `Full, ${waiting} waiting` : "Full"
  return vacancies <= LOW_VACANCIES
    ? `${vacancies} left, almost full`
    : `${vacancies} left`
}

export type VacancyTone = "full" | "low" | "ok"

/** "full" for none left, "low" for five or fewer, "ok" for the rest. */
export function vacancyTone([vacancies]: VacancyCounts): VacancyTone {
  if (vacancies === 0) return "full"
  return vacancies <= LOW_VACANCIES ? "low" : "ok"
}

/** Text colour per tone. Call sites leave "ok" as their own default. */
export const VACANCY_TONE_CLASS: Record<VacancyTone, string | undefined> = {
  full: "text-destructive",
  low: "text-warning",
  ok: undefined
}

/** Dot fill per tone: red when full, yellow when low, green when there is room. */
export const VACANCY_TONE_DOT_CLASS: Record<VacancyTone, string> = {
  full: "bg-destructive",
  low: "bg-warning",
  ok: "bg-success"
}

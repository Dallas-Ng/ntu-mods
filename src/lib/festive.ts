import { singaporeDateParts } from "@/lib/singapore-time"

export type Festival = "christmas" | "new-year"

export const isFestival = (value: string): value is Festival =>
  value === "christmas" || value === "new-year"

/**
 * The festival on this Singapore date: Christmas from 21 to 27 December, New
 * Year from 28 December to 3 January. It returns every year.
 */
export function festivalOn(now = new Date()): Festival | null {
  const { month, day } = singaporeDateParts(now)
  if (month === 12 && day >= 28) return "new-year"
  if (month === 12 && day >= 21) return "christmas"
  if (month === 1 && day <= 3) return "new-year"
  return null
}

/** The year being welcomed: next year in December, this year in January. */
export function festiveYear(now = new Date()): {
  year: number
  arrived: boolean
} {
  const { year, month } = singaporeDateParts(now)
  return month === 12
    ? { year: year + 1, arrived: false }
    : { year, arrived: true }
}

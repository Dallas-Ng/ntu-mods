import { formatShortDate } from "@/lib/format"

const DAY_MS = 24 * 60 * 60 * 1000

/** "2026-12-16" -> "16 Dec 2026", fixed month names in UTC. */
export const formatUpdatedDate = (isoDate: string): string =>
  formatShortDate(isoDate)

/**
 * "Updated today", "Updated yesterday" or "Updated 3 days ago", counted in
 * calendar days between `isoDate` and `todayIso` (both YYYY-MM-DD).
 */
export const formatUpdatedRelative = (
  isoDate: string,
  todayIso: string
): string => {
  const days = Math.round((Date.parse(todayIso) - Date.parse(isoDate)) / DAY_MS)
  if (days <= 0) return "Updated today"
  if (days === 1) return "Updated yesterday"
  return `Updated ${days} days ago`
}

/** "Data last changed 16 Dec 2026" for a YYYY-MM-DD date. */
export const formatUpdatedTooltip = (isoDate: string): string =>
  `Data last changed ${formatUpdatedDate(isoDate)}`

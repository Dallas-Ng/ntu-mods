/** One reading of an index's numbers, from vacancy_history. */
export type HistoryRow = {
  index: string
  at: number
  vacancies: number
  waitlist: number
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/**
 * How long each index took to fill this registration round, in milliseconds,
 * keyed by index: from its first open reading to the first later reading with
 * no vacancies. An index that never fills, or was already full the first time
 * it was seen (so its fill happened outside our window), is left out.
 */
export function timeToFull(rows: HistoryRow[]): Record<string, number> {
  const byIndex = new Map<string, HistoryRow[]>()
  for (const row of rows) {
    const seen = byIndex.get(row.index)
    if (seen) seen.push(row)
    else byIndex.set(row.index, [row])
  }

  const result: Record<string, number> = {}
  for (const [index, seen] of byIndex) {
    const sorted = [...seen].sort((a, b) => a.at - b.at)
    const first = sorted[0]
    if (!first || first.vacancies === 0) continue
    // The first later reading with no vacancies. An index that reopens and
    // fills again keeps the first fill.
    const filled = sorted.find(
      (row) => row.at > first.at && row.vacancies === 0
    )
    if (filled) result[index] = filled.at - first.at
  }
  return result
}

/**
 * "under 10 min", "24 min", "3 hr", "1 day". Coarser than updatedLabel because
 * a fill is a memory of the round, not a live countdown.
 */
export function durationLabel(ms: number): string {
  if (ms < 10 * MINUTE) return "under 10 min"
  const minutes = Math.floor(ms / MINUTE)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(ms / HOUR)
  if (hours < 24) return `${hours} hr`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? "day" : "days"}`
}

/**
 * "Filled in under 10 min", "Filled after 3 hr": a line in the module page's
 * table.
 */
export const fillLabel = (ms: number): string =>
  ms < 10 * MINUTE
    ? "Filled in under 10 min"
    : `Filled after ${durationLabel(ms)}`

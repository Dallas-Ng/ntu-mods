import type { VacancyFeed } from "./feed"

/**
 * Removes the indexes NTU's vacancy page reports as full (zero vacancies) for
 * `semester`, so the generator cannot pick them. Locked modules keep every
 * index, indexes NTU does not list are kept, and a module whose indexes would
 * all disappear keeps them all, since it still has to be scheduled.
 *
 * Returns the input unchanged when there is no feed for this semester.
 */
export function withoutFullIndexes(
  allIndexes: Record<string, Indexes>,
  feed: VacancyFeed | null,
  semester: string,
  keep: string[]
): Record<string, Indexes> {
  if (!feed || feed.semester !== semester) return allIndexes

  const locked = new Set(keep)
  let filtered: Record<string, Indexes> | null = null

  for (const [moduleKey, indexes] of Object.entries(allIndexes)) {
    const course = feed.courses[moduleKey]
    if (!course || locked.has(moduleKey)) continue

    const entries = Object.entries(indexes)
    const available = entries.filter(([indexKey]) => {
      const counts = course.indexes[indexKey]
      return !counts || counts[0] !== 0
    })
    if (available.length === 0 || available.length === entries.length) continue

    filtered ??= { ...allIndexes }
    filtered[moduleKey] = Object.fromEntries(available)
  }

  return filtered ?? allIndexes
}

import type { SiteChange } from "./site-changes"

interface Dated {
  /** YYYY-MM-DD */
  date: string
}

export interface ChangelogDay<Release, Change> {
  date: string
  /** The cards written for the day, if any. */
  releases: Release[]
  /** What else changed that day. */
  others: Change[]
}

/** Pairs the written cards with the day's other changes, newest day first. */
export function groupByDay<Release extends Dated, Change extends Dated>(
  releases: readonly Release[],
  others: readonly Change[]
): ChangelogDay<Release, Change>[] {
  const dates = new Set([...releases, ...others].map(({ date }) => date))
  return [...dates]
    .sort()
    .reverse()
    .map((date) => ({
      date,
      releases: releases.filter((release) => release.date === date),
      others: others.filter((change) => change.date === date)
    }))
}

/**
 * The changes no card describes. Matched by pull request rather than by day, so
 * a card can cover work merged on another date.
 */
export function leftOut(
  changes: readonly SiteChange[],
  releases: readonly { covers?: number[] }[]
): SiteChange[] {
  const covered = new Set(releases.flatMap(({ covers }) => covers ?? []))
  return changes.filter(
    // Refreshes are left to the data updates, which say what changed.
    ({ pr, refresh, announced }) => !refresh && !announced && !covered.has(pr)
  )
}

/**
 * Turns squash-commit subjects into the list of changes on /changelog. Pure, so
 * the build script (scripts/build-changes.mts) and the tests can share it.
 */

import type { ChangelogCategory } from "../config/changelog-data"
import { formatMonthYear, parseDisplayDateUtc } from "./format"

export type SiteChangeKind = ChangelogCategory | "Technical"

export interface SiteChange {
  /** Pull request number. */
  pr: number
  /** YYYY-MM-DD in Singapore. */
  date: string
  kind: SiteChangeKind
  title: string
  /** A daily course data refresh; src/data/data-updates.json says what changed. */
  refresh?: true
  /** It wrote its own changelog entry, so it is not listed a second time. */
  announced?: true
}

const KIND_BY_TYPE: Record<string, SiteChangeKind> = {
  feat: "New Feature",
  fix: "Bug Fix",
  hotfix: "Bug Fix",
  perf: "Performance",
  content: "Content",
  data: "Data",
  chore: "Technical",
  ci: "Technical",
  build: "Technical",
  test: "Technical",
  refactor: "Technical",
  docs: "Technical",
  style: "Improvement",
  update: "Improvement",
  revert: "Improvement"
}

// A feat or fix here changes nothing a visitor can see.
const INTERNAL_SCOPES = new Set([
  "admin",
  "agents",
  "analytics",
  "archive",
  "build",
  "cache",
  "ci",
  "consent",
  "db",
  "debug",
  "deploy",
  "deps",
  "dev",
  "discovery",
  "e2e",
  "hydration",
  "markdown",
  "metrics",
  "scraper",
  "security",
  "seo",
  "sitemap"
])

// Titles naming the machinery rather than the site. This catches the many that
// carry no scope, and those whose scope alone looks visible.
const INTERNAL_WORDS =
  /\b(?:aria-\w+|CI|Cloudflare|D1|deps|E2E|GSC|IndexNow|JSON-LD|observability|pnpm|PostHog|prettier|README|refactor\w*|SEO|SSR|unit test|unused|Vite|Workers?|wrangler)\b|cross-origin|hydration|import errors|code-scanning|data refresh PR|\.well-known|discovery|for agents|loader|break the build|release ID/i

// The kind of a title with no "feat:" or "fix:" to say so.
const KIND_BY_VERB: [RegExp, SiteChangeKind][] = [
  [/^add(?:ed)?\b/i, "New Feature"],
  [/^fix(?:ed|es)?\b/i, "Bug Fix"],
  [/^speed up\b/i, "Performance"]
]

/**
 * Titles come from GitHub as written. This is only for one that should not be
 * public, keyed by pull request number.
 */
const REWORDED: Record<number, string> = {
  459: "Add a private dashboard for running the site"
}

/** Pull requests left off the changelog, by number. */
const HIDDEN = new Set([470])

/** Undefined for a commit without a pull request, or one that is hidden. */
export function parseSiteChange(
  subject: string,
  date: string
): SiteChange | undefined {
  // "fix: thing (#387) (#388)" names the issue first, the pull request last.
  const numbers = /((?:\s*\(#\d+\))+)$/.exec(subject)
  if (!numbers) return undefined
  const pr = Number(/(\d+)\)$/.exec(numbers[1])?.[1])
  if (HIDDEN.has(pr)) return undefined

  const text = subject.slice(0, numbers.index).trim()
  const prefix = /^([a-z]+)(?:\(([^)]*)\))?!?:\s*(.+)$/i.exec(text)
  const type = prefix?.[1].toLowerCase() ?? ""
  const known = type in KIND_BY_TYPE
  const scopes = known ? (prefix?.[2] ?? "").split(",") : []
  const title = REWORDED[pr] ?? (known && prefix ? prefix[3] : text)

  let kind: SiteChangeKind = known
    ? KIND_BY_TYPE[type]
    : (KIND_BY_VERB.find(([verb]) => verb.test(title))?.[1] ?? "Improvement")
  if (type === "chore" && scopes.includes("data")) kind = "Data"
  if (type === "docs" && scopes.includes("articles")) kind = "Content"
  if (
    (scopes[0] && scopes.every((s) => INTERNAL_SCOPES.has(s.trim()))) ||
    (kind !== "Data" && kind !== "Content" && INTERNAL_WORDS.test(title))
  ) {
    kind = "Technical"
  }

  return {
    pr,
    date,
    kind,
    // Only a plain lowercase word: "iOS" stays as it is.
    title: title.replace(/^[a-z](?=[a-z]*(?![A-Za-z]))/, (c) =>
      c.toUpperCase()
    ),
    ...(kind === "Data" && title.endsWith("(automated)")
      ? { refresh: true as const }
      : {})
  }
}

/** How many changes each month had, newest month first. */
export function countByMonth(changes: readonly SiteChange[]) {
  const months = new Map<string, number>()
  for (const { date } of changes) {
    const id = date.slice(0, 7)
    months.set(id, (months.get(id) ?? 0) + 1)
  }
  return [...months]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([id, total]) => ({ id, label: formatMonthYear(`${id}-01`), total }))
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Subjects of the commits that announced themselves in the changelog, read from
 * `git log --format=@%cI%x09%s --patch --unified=0` of the changelog file. One
 * that only added releases for other days (older work written up later) did not
 * announce itself, so it stays listed. Nor did the one that created the file,
 * which moved the releases written so far into it.
 */
export function parseAnnounced(log: string): Set<string> {
  const announced = new Set<string>()
  for (const commit of log.split(/^@(?!@)/m)) {
    if (!/^\+.*category:/m.test(commit)) continue
    if (/^--- \/dev\/null$/m.test(commit)) continue
    const [committed, subject = ""] = commit.split("\n", 1)[0].split("\t")
    const dates = [...commit.matchAll(/^\+\s*date: "([^"]+)"/gm)]
    const isOwn = dates.some(
      ([, date]) =>
        Math.abs(parseDisplayDateUtc(date) - Date.parse(committed)) < 7 * DAY_MS
    )
    // Without a new date, it added to a release that was already there.
    if (dates.length === 0 || isOwn) announced.add(subject)
  }
  return announced
}

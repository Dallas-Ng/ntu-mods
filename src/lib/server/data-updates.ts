/**
 * When the course data changed, for the navbar's "Updated 3 days ago" (through
 * status.json) and the developer data freshness page. Build time only: it reads
 * git and the changelog.
 *
 * The scraper does not stamp its output, so two sources are combined:
 *
 * - The git history of the data files, exact but missing on CI, which builds from
 *   a shallow clone where every file carries the checkout's date (the same
 *   reason build-sitemap.mts skips git dates there);
 * - Automated daily updates in src/data/data-updates.json and historical
 *   changelog releases with a "Data" item, which a data refresh should add.
 */

import { execFileSync } from "node:child_process"
import { isValidElement, type ReactNode } from "react"

import {
  CHANGELOG,
  getReleaseSlug,
  type ChangelogItem
} from "@/config/changelog-data"
import rawDataUpdates from "@/data/data-updates.json"
import { parseDisplayDateUtc } from "@/lib/format"
import { toSingaporeIsoDate } from "@/lib/singapore-time"

export type DataUpdateKind = "courses" | "timetables" | "exams"

export interface DataUpdateLink {
  label: string
  href: string
}

export interface DataUpdateItemRecord {
  kind: DataUpdateKind
  text: string
  courses: string[]
  links?: DataUpdateLink[]
}

export interface DataUpdateRecord {
  /** YYYY-MM-DD */
  date: string
  /** Display date, e.g. "19 Dec 2026". */
  displayDate: string
  title: string
  semesters: string[]
  semesterLabels: string[]
  items: DataUpdateItemRecord[]
}

export interface DataUpdateItem extends ChangelogItem {
  kind: DataUpdateKind
  courses?: string[]
  links?: DataUpdateLink[]
  /** Plain text for automated entries, used when linkifying module codes/links. */
  text?: string
}

export interface DataUpdate {
  /** YYYY-MM-DD */
  date: string
  /** As written in the changelog or data-updates.json, e.g. "23 Nov 2026". */
  label: string
  title: string
  /** Anchor of the update on /changelog. */
  slug: string
  /** Full link including hash anchor. */
  href: string
  items: DataUpdateItem[]
}

const DATA_DIRS = [
  "src/data/api/metadata",
  "src/data/api/indexes",
  "src/data/api/exams"
]

/** The words of a changelog entry, without its markup. */
export const plainText = (node: ReactNode): string => {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(plainText).join("")
  if (isValidElement<{ children?: ReactNode }>(node))
    return plainText(node.props.children)
  return ""
}

export function inferDataUpdateKind(text: string): DataUpdateKind {
  if (/\bexam/i.test(text) && !/\bcourse data\b/i.test(text)) return "exams"
  if (
    /\b(venue|timetable|class index)/i.test(text) &&
    !/\bcourse data\b/i.test(text)
  )
    return "timetables"
  return "courses"
}

/**
 * Automated daily course data updates from src/data/data-updates.json, newest
 * first.
 */
export function getAutomatedDataUpdates(): DataUpdateRecord[] {
  return rawDataUpdates as DataUpdateRecord[]
}

/**
 * Automated daily updates merged with historical "Data" changelog releases,
 * newest first.
 */
export function getDataUpdates(): DataUpdate[] {
  const automated: DataUpdate[] = getAutomatedDataUpdates().map((entry) => {
    const slug = getReleaseSlug({
      id: "",
      title: entry.title,
      date: entry.displayDate,
      items: []
    })
    return {
      date: entry.date,
      label: entry.displayDate,
      title: entry.title,
      slug,
      href: `/changelog#${slug}`,
      items: entry.items.map((item) => ({
        category: "Data" as const,
        kind: item.kind,
        content: item.text,
        courses: item.courses,
        links: item.links,
        text: item.text
      }))
    }
  })

  const historical: DataUpdate[] = CHANGELOG.flatMap((release) => {
    const items = release.items.filter((i) => i.category === "Data")
    const ms = parseDisplayDateUtc(release.date)
    if (items.length === 0 || Number.isNaN(ms)) return []
    const slug = getReleaseSlug(release)
    return [
      {
        date: new Date(ms).toISOString().slice(0, 10),
        label: release.date,
        title: release.title,
        slug,
        href: `/changelog#${slug}`,
        items: items.map((item) => ({
          ...item,
          kind: inferDataUpdateKind(plainText(item.content))
        }))
      }
    ]
  })

  return [...automated, ...historical].sort((a, b) =>
    b.date.localeCompare(a.date)
  )
}

/** The last commit that touched the data files, or undefined without history. */
function gitDataDate(): string | undefined {
  try {
    const shallow =
      execFileSync("git", ["rev-parse", "--is-shallow-repository"], {
        encoding: "utf8"
      }).trim() !== "false"
    if (shallow) return undefined
    const out = execFileSync(
      "git",
      ["log", "-1", "--format=%cI", "--", ...DATA_DIRS],
      { encoding: "utf8" }
    ).trim()
    return out ? (toSingaporeIsoDate(out) ?? undefined) : undefined
  } catch {
    // No git (a source tarball, or a runtime without child processes).
    return undefined
  }
}

/** When the data last changed, YYYY-MM-DD, or undefined if neither source knows. */
export function getLastDataUpdate(): string | undefined {
  const dates = [gitDataDate(), getDataUpdates()[0]?.date].filter(
    (d): d is string => Boolean(d)
  )
  return dates.sort().at(-1)
}

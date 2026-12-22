// Shared query and serialisation helpers for Programme AU requirements across
// the REST API (/api/programme-au), MCP server and WebMCP browser tools.

import {
  computeBucketTargets,
  getProgrammeAuCohort,
  getProgrammeAuCohorts,
  getProgrammeById,
  searchProgrammes,
  type BucketSummary,
  type ProgrammeAuCohortMeta,
  type ProgrammeAuEntry,
  type ProgrammeAuFlags,
  type ProgrammeCategory
} from "@/lib/programme-au"
import { ToolError } from "@/lib/webmcp/core"

/** A cohort with no published requirements. The REST route answers 404. */
export class UnknownCohortError extends ToolError {}

export interface SerialisedProgrammeYear extends BucketSummary {
  year: number
}

export interface SerialisedProgramme {
  id: string
  name: string
  group?: string
  category: ProgrammeCategory
  categoryLabel: string
  subCategory?: string
  durationYears: number
  flags: ProgrammeAuFlags
  page: number
  totals: BucketSummary
  years?: SerialisedProgrammeYear[]
}

export interface SerialiseProgrammeOptions {
  noPhysics?: boolean
  includeYears?: boolean
}

export function serialiseProgramme(
  entry: ProgrammeAuEntry,
  opts: SerialiseProgrammeOptions = {}
): SerialisedProgramme {
  const noPhysics = opts.noPhysics ?? false
  const includeYears = opts.includeYears ?? true
  return {
    id: entry.id,
    name: entry.name,
    ...(entry.group ? { group: entry.group } : {}),
    category: entry.category,
    categoryLabel: entry.categoryLabel,
    ...(entry.subCategory ? { subCategory: entry.subCategory } : {}),
    durationYears: entry.durationYears,
    flags: entry.flags,
    page: entry.page,
    totals: computeBucketTargets(entry, { noPhysics }),
    ...(includeYears
      ? {
          years: entry.years.map((year) => ({
            year: year.year,
            ...computeBucketTargets({ ...entry, totals: year }, { noPhysics })
          }))
        }
      : {})
  }
}

export interface ProgrammeAuQueryArgs {
  id?: string
  cohort?: string
  query?: string
  category?: ProgrammeCategory | "all"
  noPhysics?: boolean
  limit?: number
  includeYears?: boolean
}

export interface ProgrammeAuQueryResult {
  cohort: string
  academicYear: string
  label: string
  updatedOn: string
  sourceUrl: string
  availableCohorts: ProgrammeAuCohortMeta[]
  footnotes: string[]
  noPhysics: boolean
  total: number
  shown: number
  programmes: SerialisedProgramme[]
  found?: boolean
  note?: string
}

/** Year-by-year totals are on by default up to this many matches. */
export const DEFAULT_LIST_YEARS_LIMIT = 10

export function queryProgrammeAu(
  args: ProgrammeAuQueryArgs = {}
): ProgrammeAuQueryResult {
  const {
    id,
    cohort,
    query = "",
    category = "all",
    noPhysics = false,
    limit,
    includeYears
  } = args

  const availableCohorts = getProgrammeAuCohorts()
  if (
    cohort !== undefined &&
    !availableCohorts.some((item) => item.cohort === cohort)
  ) {
    throw new UnknownCohortError(
      `No cohort ${cohort}. Available cohorts: ${availableCohorts.map((item) => item.cohort).join(", ")}.`
    )
  }
  const file = getProgrammeAuCohort(cohort)

  const matched = id
    ? (() => {
        const entry = getProgrammeById(id, file.cohort)
        return entry ? [entry] : []
      })()
    : searchProgrammes(file.programmes, query, {
        category,
        includeTbc: true
      })

  const shown = limit !== undefined ? matched.slice(0, limit) : matched
  const shouldIncludeYears =
    includeYears ?? (Boolean(id) || matched.length <= DEFAULT_LIST_YEARS_LIMIT)

  return {
    cohort: file.cohort,
    academicYear: file.academicYear,
    label: file.label,
    updatedOn: file.updatedOn,
    sourceUrl: file.sourceUrl,
    availableCohorts,
    footnotes: file.footnotes,
    noPhysics,
    total: matched.length,
    shown: shown.length,
    programmes: shown.map((entry) =>
      serialiseProgramme(entry, {
        noPhysics,
        includeYears: shouldIncludeYears
      })
    ),
    ...(id
      ? {
          found: matched.length > 0,
          ...(matched.length === 0
            ? {
                note: `No programme ${id} exists in cohort ${file.cohort}. Use a query to find related programmes.`
              }
            : {})
        }
      : {})
  }
}

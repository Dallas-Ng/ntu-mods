import SEMESTERS_JSON from "@/data/api/semesters.json"

export const [latestYear, latestSemester] = (
  SEMESTERS_JSON[0]?.code ?? "2025;2"
).split(";")

/** Special terms are coded `S` or `T` in NTU data. */
export const isSpecialTermCode = (semester: string): boolean =>
  semester === "S" || semester === "T"

/** "1" -> "Semester 1"; "S"/"T" -> "Special Term". */
export const termNameLong = (semester: string): string =>
  isSpecialTermCode(semester) ? "Special Term" : `Semester ${semester}`

/** "1" -> "S1"; "S"/"T" -> "Special Term". */
export const termNameShort = (semester: string): string =>
  isSpecialTermCode(semester) ? "Special Term" : `S${semester}`

/**
 * Academic year label: "AY2026" by default or with "short", "AY2026/2027" with
 * "full", and "AY26/27" with "compact".
 */
export const formatAcademicYear = (
  year: string,
  style: "full" | "short" | "compact" = "short"
): string => {
  if (style === "short") return `AY${year}`
  const next = String(Number(year) + 1)
  if (style === "full") return `AY${year}/${next}`
  return `AY${year.slice(2)}/${next.slice(2)}`
}

/** "2026" -> "AY2026/27". */
export const formatAcademicYearSlash = (year: string): string =>
  `AY${year}/${String(Number(year) + 1).slice(2)}`

/** "2026", "2" -> "AY2026/27 Semester 2"; "S"/"T" -> "AY2026/27 Special Term". */
export const formatSemesterSlash = (year: string, semester: string): string =>
  `${formatAcademicYearSlash(year)} ${termNameLong(semester)}`

/** "2026", "2" -> "AY2026 Semester 2"; "S"/"T" -> "AY2026 Special Term". */
export const formatSemesterLong = (year: string, semester: string): string =>
  `${formatAcademicYear(year)} ${termNameLong(semester)}`

/** "2026", "2" -> "AY2026 S2"; "S"/"T" -> "AY2026 Special Term". */
export const formatSemesterShort = (year: string, semester: string): string =>
  `${formatAcademicYear(year)} ${termNameShort(semester)}`

/** "2026", "2" -> "AY26/27 S2"; "S"/"T" -> "AY26/27 Special Term". */
export const formatSemesterCompact = (year: string, semester: string): string =>
  `${formatAcademicYear(year, "compact")} ${termNameShort(semester)}`

/** Add/drop runs to the end of Teaching Week 2; NTU publishes no dates. */
export const ADD_DROP_WEEKS = 2

const SEMESTER_CODE_PATTERN = /^([0-9]{4})[;_](1|2|S|T)$/

/**
 * Parses "2026;2" or "2026_2" (and the special term codes) into its parts, or
 * null when the code is malformed.
 */
export const parseSemesterCode = (
  code: string
): { year: string; semester: string } | null => {
  const match = SEMESTER_CODE_PATTERN.exec(code)
  if (!match) return null
  return { year: match[1], semester: match[2] }
}

export const LATEST_SEMESTER_LABEL = formatSemesterLong(
  latestYear,
  latestSemester
)

export const LATEST_SEMESTER_LABEL_SHORT = formatSemesterShort(
  latestYear,
  latestSemester
)

/**
 * Two-digit academic year, e.g. "AY26/27 S2", for tight spots like filter
 * chips.
 */
export const LATEST_SEMESTER_LABEL_COMPACT = formatSemesterCompact(
  latestYear,
  latestSemester
)

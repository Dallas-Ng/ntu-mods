import SEMESTERS from "@/data/api/semesters.json"

import { formatAcademicYear, formatSemesterLong } from "@/lib/semesters"

/** Renders `backtick` spans in a plain string as inline HTML code. */
export const backtickToCode = (text: string) =>
  text.replace(/`([^`]+)`/g, "<code>$1</code>")

// semesters.json is newest first, so the earliest term is the last entry.
const [earliestYear, earliestSemester] =
  SEMESTERS[SEMESTERS.length - 1].code.split(";")

export const EARLIEST_SEMESTER = formatSemesterLong(
  earliestYear,
  earliestSemester
)

export const EARLIEST_YEAR = formatAcademicYear(earliestYear)

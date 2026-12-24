import SEMESTERS from "@/data/api/semesters.json"

import type { AllModule } from "@/types/mods"
import { filterModules } from "@/lib/filter-modules"
import { programmeAuArgs, type Args } from "@/lib/mcp/validate"
import { VACANCY_INFO } from "@/lib/vacancy/format"
import type { VacancyFeed } from "@/lib/vacancy/feed"
import { getModuleLabels, isBde } from "@/lib/module-labels"
import { getTopic, matchesTopic } from "@/lib/module-topics"
import { queryProgrammeAu } from "@/lib/programme-au-query"
import { latestSemester, latestYear } from "@/lib/semesters"
import { ToolError } from "@/lib/webmcp/core"

// Pure helpers shared by the browser WebMCP handlers and the worker's /mcp
// handlers, so both search, filter and describe data the same way.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/ // e.g. "2026-11-03"
const WRITTEN_DATE = /^(\d{1,2}) +([a-z]{3,9}) +(\d{4})$/ // e.g. "3 nov 2026"

export const DAYS = [
  "Online/TBA",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun"
]

export const describeSlot = (slot: Index) => ({
  type: slot.isCustom ? slot.remarks : slot.type,
  group: slot.group,
  day: DAYS[slot.day] ?? "Online/TBA",
  time: slot.day ? slot.time : "no fixed time",
  venue: slot.venue,
  remarks: slot.isCustom ? "" : slot.remarks
})

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december"
]

/**
 * "2026-11-23", "23 Nov 2026" or "23 November 2026" -> "23 november 2026", the
 * casing list_exams compares in. Blank means no date filter. Anything else is
 * an error, because it would match no exam and read as "no exams that day".
 */
export function normaliseDate(value: string): string {
  const v = value.trim().toLowerCase()
  if (!v) return ""
  const iso = ISO_DATE.exec(v)
  const written = WRITTEN_DATE.exec(v)
  const year = Number(iso?.[1] ?? written?.[3])
  const day = Number(iso?.[3] ?? written?.[1])
  const month = iso
    ? Number(iso[2]) - 1
    : MONTHS.findIndex((name) => written && name.startsWith(written[2]))
  const date = new Date(Date.UTC(year, month, day))
  // Rejects dates that do not exist, such as 31 February.
  if (
    month < 0 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    throw new ToolError(
      `"${value.trim().slice(0, 40)}" is not a date. Use YYYY-MM-DD or a written date with the year, such as 23 November 2026.`
    )
  }
  return `${day} ${MONTHS[month]} ${year}`
}

export interface SearchArgs {
  query: string
  category: string
  school: string
  level: string
  au?: number
  currentOnly: boolean
  limit: number
  /** Only modules NTU does not list in the exam timetable. */
  noExam?: boolean
  noPrerequisites?: boolean
  passFail?: boolean
  /** A MODULE_TOPICS slug. */
  topic?: string
}

const labelFilter = (args: SearchArgs): string | undefined => {
  const ids: string[] = []
  if (args.noExam) ids.push("noExam")
  if (args.noPrerequisites) ids.push("noPrerequisites")
  if (args.passFail) ids.push("passFail")
  return ids.length > 0 ? ids.join(",") : undefined
}

/**
 * Search_modules for the browser and for /mcp. `base` prefixes the module URL:
 * empty in the page, the site origin for agents that are not on it.
 * `descriptions` is the lazy search file (code -> [title, description]);
 * without it only codes and titles are matched, which is what the agent gets
 * for a code-shaped query that never needs the file.
 */
export function searchModuleList(
  modules: AllModule[],
  args: SearchArgs,
  base = "",
  descriptions?: Record<string, [string, string]>
) {
  let results = filterModules(modules, {
    searchTerm: args.query.trim(),
    moduleType: args.category,
    moduleFaculty: args.school,
    moduleLevel: args.level,
    moduleLabels: labelFilter(args),
    currentOnly: args.currentOnly,
    descriptions
  })
  if (args.au !== undefined) {
    results = results.filter((m) => parseFloat(m.au) === args.au)
  }
  if (args.topic) {
    const topic = getTopic(args.topic)
    // The validator and the input schema reject unknown slugs; ignoring one
    // here would silently return unfiltered results instead of failing.
    if (topic) {
      results = results.filter((m) => {
        if (topic.scope === "bde" && !isBde(m)) return false
        const entry = descriptions?.[m.code]
        return matchesTopic(
          topic,
          m.code,
          m.title || entry?.[0] || "",
          entry?.[1] ?? ""
        )
      })
    }
  }
  return {
    total: results.length,
    shown: Math.min(results.length, args.limit),
    modules: results.slice(0, args.limit).map((m) => ({
      code: m.code,
      title: m.title,
      au: parseFloat(m.au),
      school: m.faculty || null,
      categories: m.categories ?? [],
      isBde: isBde(m),
      labels: getModuleLabels(m).map((l) => l.id),
      offeredThisSemester: Boolean(m.isCurrentSemester),
      lastOffered:
        m.latestYear && m.latestSemester
          ? `${m.latestYear};${m.latestSemester}`
          : null,
      url: `${base}/mods/${m.code}`
    }))
  }
}

/** List_semesters result shared by /mcp and WebMCP. */
export const listSemestersResult = () => ({
  current: `${latestYear};${latestSemester}`,
  semesters: SEMESTERS.map((s) => ({ code: s.code, name: s.name }))
})

/** Structured not-found result for get_module. */
export const moduleNotFound = (code: string) => ({
  code,
  found: false as const,
  note: `No module ${code} exists in the NTU data. Use search_modules to find related codes.`
})

/** Get_module_indexes result shared by /mcp and WebMCP. */
export function moduleIndexesResult(
  code: string,
  semester: string,
  moduleIndexes: Record<string, Index[]> | null | undefined,
  note?: string
) {
  const entries = moduleIndexes ? Object.entries(moduleIndexes) : []
  if (entries.length === 0) {
    return {
      code,
      semester,
      offered: false,
      indexCount: 0,
      indexes: [],
      note: note ?? `${code} has no indexes in ${semester}.`
    }
  }
  return {
    code,
    semester,
    offered: true,
    indexCount: entries.length,
    indexes: entries.map(([index, slots]) => ({
      index,
      slots: slots.map(describeSlot)
    }))
  }
}

/**
 * Get_vacancies result shared by /mcp and WebMCP, covering both found and
 * unavailable readings. The feed writes the semester as "2026_2"; the tools all
 * use "2026;2".
 */
export function vacancyToolResult(feed: VacancyFeed, code: string) {
  const semester = feed.semester?.replace("_", ";") ?? null
  const course = feed.semester ? feed.courses[code] : undefined
  if (!feed.semester || !course) {
    return {
      code,
      semester,
      available: false,
      updatedAt: null,
      refresh: VACANCY_INFO,
      indexes: [],
      note: semester
        ? `${code} has no vacancy data for ${semester}.`
        : "No vacancy data is currently available."
    }
  }
  return {
    code,
    semester,
    available: true,
    updatedAt: new Date(course.at).toISOString(),
    refresh: VACANCY_INFO,
    indexes: Object.entries(course.indexes)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([index, [vacancies, waitlist]]) => ({
        index,
        vacancies,
        waitlist
      }))
  }
}

/** Get_exam result shared by /mcp and WebMCP. */
export function examResult(
  code: string,
  semester: string,
  exam: Exam | undefined
) {
  if (!exam) {
    return {
      code,
      semester,
      hasExam: false,
      venue: "not published in this data",
      note: `${code} has no exam listed for ${semester}.`
    }
  }
  return {
    code,
    semester,
    hasExam: true,
    ...exam,
    venue: "not published in this data"
  }
}

/**
 * List_exams: exams whose code or name contains `query`, optionally on one
 * date.
 */
export function filterExams(
  exams: Exam[],
  args: { query: string; date: string; limit: number }
) {
  const query = args.query.trim().toLowerCase()
  const date = normaliseDate(args.date)
  const matches = exams.filter(
    (e) =>
      (!query ||
        e.key.toLowerCase().includes(query) ||
        e.name.toLowerCase().includes(query)) &&
      (!date || e.date.toLowerCase() === date)
  )
  const shown = matches.slice(0, args.limit)
  return { total: matches.length, shown: shown.length, exams: shown }
}

const CLOCK_TIME = /^(\d{1,2})[.:](\d{2})\s*(am|pm)$/i // e.g. "9.00 am" -> "9", "00", "am"

/** "9.00 am" -> minutes since midnight; NaN if the format is unfamiliar. */
const examMinutes = (value: string) => {
  const m = CLOCK_TIME.exec(value.trim())
  if (!m) return NaN
  return (
    ((Number(m[1]) % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0)) * 60 +
    Number(m[2])
  )
}

/** Pairs of modules whose exams overlap. */
export function findExamClashes(exams: Record<string, Exam>, codes: string[]) {
  const mine = codes.flatMap((code) => (exams[code] ? [exams[code]] : []))
  const clashes: { between: [string, string]; date: string }[] = []
  for (let i = 0; i < mine.length; i++) {
    for (let j = i + 1; j < mine.length; j++) {
      const a = mine[i]
      const b = mine[j]
      if (a.date !== b.date) continue
      const [aS, aE, bS, bE] = [
        a.start_time,
        a.end_time,
        b.start_time,
        b.end_time
      ].map(examMinutes)
      if (aS < bE && bS < aE)
        clashes.push({ between: [a.key, b.key], date: a.date })
    }
  }
  return { exams: mine, clashes }
}

/** Get_programme_au tool result shared by /mcp and WebMCP. */
export function programmeAuToolResult(args: Args) {
  return queryProgrammeAu(programmeAuArgs(args))
}

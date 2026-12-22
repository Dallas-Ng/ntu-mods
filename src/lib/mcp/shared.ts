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

// Pure helpers shared by the browser WebMCP handlers and the worker's /mcp
// handlers, so both search, filter and describe data the same way.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/ // e.g. "2026-11-03"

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

/**
 * "2026-11-23" or "23 Nov 2026" -> "23 november 2026", the casing list_exams
 * compares in.
 */
export function normaliseDate(value: string): string {
  const v = value.trim()
  if (!v) return ""
  const iso = ISO_DATE.exec(v)
  if (iso) {
    const month = new Date(
      Date.UTC(2000, Number(iso[2]) - 1, 1)
    ).toLocaleString("en-GB", {
      month: "long",
      timeZone: "UTC"
    })
    return `${Number(iso[3])} ${month} ${iso[1]}`.toLowerCase()
  }
  return v.toLowerCase()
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
 * unavailable readings.
 */
export function vacancyToolResult(feed: VacancyFeed, code: string) {
  const course = feed.semester ? feed.courses[code] : undefined
  if (!feed.semester || !course) {
    return {
      code,
      semester: feed.semester,
      available: false,
      updatedAt: null,
      refresh: VACANCY_INFO,
      indexes: [],
      note: feed.semester
        ? `${code} has no vacancy data for ${feed.semester}.`
        : "No vacancy data is currently available."
    }
  }
  return {
    code,
    semester: feed.semester,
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
  return { total: matches.length, exams: matches.slice(0, args.limit) }
}

/** Get_programme_au tool result shared by /mcp and WebMCP. */
export function programmeAuToolResult(args: Args) {
  const { unknownCohort: _, ...result } = queryProgrammeAu(
    programmeAuArgs(args)
  )
  return result
}

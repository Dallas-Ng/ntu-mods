import type { AllModule } from "@/types/mods"
import { filterModules } from "@/lib/filter-modules"
import { VACANCY_INFO } from "@/lib/vacancy/format"
import type { VacancyFeed } from "@/lib/vacancy/feed"
import { getModuleLabels, isBde } from "@/lib/module-labels"
import { searchModules } from "@/lib/module-search"
import { getTopic, matchesTopic } from "@/lib/module-topics"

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
    searchTerm: "",
    moduleType: args.category,
    moduleFaculty: args.school,
    moduleLevel: args.level,
    moduleLabels: labelFilter(args),
    currentOnly: args.currentOnly
  })
  if (args.au !== undefined) {
    results = results.filter((m) => parseFloat(m.au) === args.au)
  }
  if (args.query.trim()) {
    results = searchModules(results, args.query, descriptions).results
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

/**
 * Get_vacancies: one module's index vacancies and waitlist lengths from the
 * feed /api/vacancies serves. Null when the feed has no data for the code, or
 * for no semester yet.
 */
export function vacancyResult(feed: VacancyFeed, code: string) {
  if (!feed.semester) return null
  const course = feed.courses[code]
  if (!course) return null
  return {
    code,
    semester: feed.semester,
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

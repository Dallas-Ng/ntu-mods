// The planning and grade tools behind /mcp and WebMCP. Pure: anything that has
// to be fetched comes in as an argument. Results link to the page that does the
// same job, so an assistant has something to cite.

import { siteConfig } from "@/config/site"
import { getAllAcademicYearCalendars } from "@/lib/academic-calendar"
import { keyDates } from "@/lib/academic-calendar-days"
import { semesterName } from "@/lib/academic-calendar-events"
import { classFor, GRADES, planBands, projectedCgpa } from "@/lib/cgpa"
import { FGO_CORE_SUBCAP } from "@/lib/fgo-optimise"
import { generateCombinations } from "@/lib/generate-timetable-combinations"
import { DEFAULT_GENERATION_CONFIG } from "@/lib/generation-config"
import {
  MCP_PLAN_DEFAULT_RESULTS,
  MCP_PLAN_MAX_MODULES,
  MCP_PLAN_MAX_RESULTS,
  MCP_PLAN_MAX_STEPS
} from "@/lib/mcp/limits"
import { describeSlot, findExamClashes } from "@/lib/mcp/shared"
import {
  limitOf,
  moduleCode,
  programmeAuArgs,
  type Args
} from "@/lib/mcp/validate"
import { hhmmToMinutes } from "@/lib/parse-time"
import {
  computeBucketTargets,
  formatProgrammeDisplayName,
  getProgrammeAuCohort,
  searchProgrammes,
  type ProgrammeAuEntry,
  type ProgrammeCategory
} from "@/lib/programme-au"
import { queryProgrammeAu } from "@/lib/programme-au-query"
import { semesterNow } from "@/lib/semester-now"
import { latestSemester, latestYear } from "@/lib/semesters"
import { singaporeToday } from "@/lib/singapore-time"
import { buildShareLink } from "@/lib/timetable-share"
import { ToolError } from "@/lib/webmcp/core"
import { sanitiseGenerationConfig } from "@/lib/webmcp/generation-input"

const page = (path: string) => `${siteConfig.url}${path}`

// ─── grades ─────────────────────────────────────────────────────────────────

const HONOURS_NOTE =
  "Unofficial. Some programmes publish their own honours bands."

function cgpaInputs(args: Args) {
  const cgpa = Number(args.currentCgpa)
  const done = Number(args.auCompleted)
  const remaining = Number(args.auRemaining)
  if (
    ![cgpa, done, remaining].every(Number.isFinite) ||
    cgpa < 0 ||
    cgpa > 5 ||
    done < 0 ||
    remaining <= 0
  ) {
    throw new ToolError(
      "currentCgpa must be 0-5, auCompleted >= 0 and auRemaining > 0."
    )
  }
  return { cgpa, done, remaining }
}

export function cgpaTargetsResult(args: Args) {
  const { cgpa, done, remaining } = cgpaInputs(args)
  return {
    note: HONOURS_NOTE,
    currentClass: classFor(cgpa),
    bands: planBands(cgpa, done, remaining).map((b) => ({
      class: b.label,
      minimumCgpa: b.min,
      averageGradePointsNeeded:
        b.status === "out of reach" ? null : Math.max(b.required, 0),
      status: b.status,
      lowestGradeThatWorks: b.grade
    })),
    url: page("/tools/cgpa-planner")
  }
}

export function projectCgpaResult(args: Args) {
  const { cgpa, done, remaining } = cgpaInputs(args)
  const points = GRADES.find(([g]) => g === args.grade)?.[1]
  if (points === undefined)
    throw new ToolError("grade must be a letter from A to D.")
  const projected = projectedCgpa(cgpa, done, remaining, points)
  return {
    projectedCgpa: Math.round(projected * 100) / 100,
    honoursClass: classFor(projected),
    note: `${HONOURS_NOTE} projectedCgpa is rounded to 2 decimals, but the class uses the exact value.`,
    url: page("/tools/cgpa-planner")
  }
}

// ─── FGO rules ──────────────────────────────────────────────────────────────

/**
 * Keep in step with content/articles/ntu-fgo-su-option-guide.md. NTU publishes
 * the quotas only on its student intranet, so the result says which rules its
 * public pages confirm.
 */
export const fgoRulesResult = () => ({
  name: "Flexible Grading Option (FGO), which replaced the S/U option",
  confirmedOnNtuPublicPages: {
    effect:
      "Converts the grade of an eligible course to Pass or No Record, which are excluded from CGPA.",
    when: "Can be declared on eligible courses taken in any semester, during any declaration period before graduation, within the quota.",
    excluded: [
      "Final Year Projects",
      "Professional Internships",
      "Professional Attachments"
    ],
    source:
      "https://www.ntu.edu.sg/mae/admissions/current-students/undergraduate/flexible-grading-option-(fgo)"
  },
  checkOnStudentIntranet: {
    quotaAu: [21, 24],
    quotaNote:
      "Most programmes have 21 or 24 AU across the whole degree. The figure depends on the programme and cohort.",
    coreIccMpeCapAu: FGO_CORE_SUBCAP,
    capNote:
      "Major Core, ICC and MPE courses share this cap, inside the overall quota. BDEs do not count towards it.",
    pass: "AU count towards the degree. The transcript shows P.",
    noRecord:
      "AU do not count. The course is left off the external transcript but still uses quota.",
    perAttempt: "Every declared attempt uses quota, including a retake.",
    alsoExcluded: "Courses with an academic sanction.",
    letterGradedMinimum:
      "Programmes set a minimum AU of Major Core and MPE that must stay letter-graded.",
    window:
      "A few days straight after results are released each semester. NTU announces the dates.",
    final: "A declaration cannot be undone."
  },
  note: "Unofficial summary. Tell the student to confirm their quota and dates in the NTU FGO portal before declaring. Use optimise_fgo to choose modules.",
  guide: page("/articles/ntu-fgo-su-option-guide"),
  url: page("/tools/fgo-optimiser")
})

// ─── degree progress ────────────────────────────────────────────────────────

/**
 * Never matched by exact name: they reuse ordinary degree names, so "Computer
 * Science" would mean TAISP. Students pass the id instead.
 */
const SCHOLAR_CATEGORIES = new Set<ProgrammeCategory>([
  "cn-yang",
  "usp",
  "taisp",
  "ngl"
])

/** An exact id, or a name that points to one programme. */
function findProgramme(
  programmes: ProgrammeAuEntry[],
  value: unknown
): ProgrammeAuEntry {
  // Ids and full names can be longer than a search query may be.
  const wanted = programmeAuArgs({ id: value }).id?.toLowerCase()
  if (!wanted) throw new ToolError("programme needs an id or a name.")
  const byId = programmes.find((p) => p.id === wanted)
  if (byId) return byId
  const byName = programmes.filter(
    (p) =>
      !SCHOLAR_CATEGORIES.has(p.category) &&
      formatProgrammeDisplayName(p).toLowerCase() === wanted
  )
  if (byName.length === 1) return byName[0]
  const { query } = programmeAuArgs({ query: value })
  const matches = searchProgrammes(programmes, query, { includeTbc: true })
  if (matches.length === 1) return matches[0]
  if (matches.length === 0) {
    throw new ToolError(
      `No programme matches "${query}". Use get_programme_au to search.`
    )
  }
  throw new ToolError(
    `"${query}" matches ${matches.length} programmes. Pass one of these ids: ${matches
      .slice(0, 8)
      .map((p) => p.id)
      .join(", ")}${matches.length > 8 ? ", ..." : ""}.`
  )
}

const TBC_NOTE = "NTU has not published the AU numbers for this programme yet."

const PROGRESS_BUCKETS = [
  ["core", "coreCompleted"],
  ["majorPe", "majorPeCompleted"],
  ["icc", "iccCompleted"],
  ["bde", "bdeCompleted"]
] as const

export function degreeProgressResult(args: Args) {
  const { cohort, noPhysics } = programmeAuArgs({
    cohort: args.cohort,
    noPhysics: args.noPhysics
  })
  // Rejects an unknown cohort with the same error as get_programme_au.
  const file = getProgrammeAuCohort(
    queryProgrammeAu({ cohort, limit: 0 }).cohort
  )
  const entry = findProgramme(file.programmes, args.programme)
  if (entry.flags.isTbc)
    throw new ToolError(`${formatProgrammeDisplayName(entry)}: ${TBC_NOTE}`)
  const targets = computeBucketTargets(entry, { noPhysics })
  const buckets = PROGRESS_BUCKETS.map(([bucket, input]) => {
    const completed = args[input]
    if (
      typeof completed !== "number" ||
      !Number.isFinite(completed) ||
      completed < 0 ||
      completed > 300
    )
      throw new ToolError(`${input} must be an AU count from 0 to 300.`)
    const required = targets[bucket]
    return {
      bucket,
      required,
      completed,
      remaining: Math.max(0, required - completed),
      // Extra AU in one bucket do not clear another.
      extra: Math.max(0, completed - required)
    }
  })
  return {
    programme: { id: entry.id, name: formatProgrammeDisplayName(entry) },
    cohort: file.cohort,
    totalRequired: targets.total,
    remaining: buckets.reduce((sum, b) => sum + b.remaining, 0),
    buckets,
    ...(targets.scholar > 0 ? { scholarAuNotChecked: targets.scholar } : {}),
    note: `Unofficial. Uses the ${file.label} intake's requirements, and other intakes can differ. The official Degree Audit has the final say.`,
    sourceUrl: file.sourceUrl,
    url: page("/tools/degree-audit")
  }
}

// ─── academic calendar ──────────────────────────────────────────────────────

export function academicCalendarResult(now = new Date()) {
  const calendars = getAllAcademicYearCalendars()
  const today = singaporeToday(now)
  const calendar = calendars.find((c) => String(c.academicYear) === latestYear)
  if (!calendar) throw new ToolError("The academic calendar is unavailable.")
  const { headline, detail, nextDayOff } = semesterNow(calendars, today)
  return {
    today,
    now: { headline, detail, nextDayOff: nextDayOff ?? null },
    academicYear: calendar.academicYear,
    // NTU marks a calendar it may still change as indicative.
    provisional: calendar.indicative,
    semesters: Object.entries(calendar.semesters).map(([code, sem]) => ({
      code,
      name: semesterName(code),
      teachingWeeks: sem.teachingWeeks,
      recess: sem.recess ?? null,
      revisionAndExams: sem.revisionAndExams ?? null,
      keyDates: keyDates(calendar, sem).map(
        ({ start, end, name, detail: what }) => ({
          start,
          end,
          name,
          ...(what ? { detail: what } : {})
        })
      )
    })),
    sourceUrl: calendar.source ?? null,
    url: page("/calendar")
  }
}

// ─── timetable ──────────────────────────────────────────────────────────────

export interface PlanData {
  /** The module's indexes in the latest semester, or null if it has none. */
  loadIndexes(code: string): Promise<Indexes | null | undefined>
  loadExams(): Promise<Record<string, Exam>>
}

/**
 * Combinations to rank. The search varies the last modules first, so a small
 * number would only compare near-identical timetables.
 */
const PLAN_CANDIDATES = 5000

export async function planTimetableResult(args: Args, data: PlanData) {
  const wanted = args.modules
  if (
    !Array.isArray(wanted) ||
    wanted.length < 1 ||
    wanted.length > MCP_PLAN_MAX_MODULES
  )
    throw new ToolError(`Pass 1 to ${MCP_PLAN_MAX_MODULES} modules.`)

  const locked: Timetable = {}
  const codes = wanted.map((row: unknown) => {
    const { code: rawCode, index } = (row ?? {}) as Args
    const code = moduleCode({ code: rawCode })
    if (index !== undefined) locked[code] = String(index).trim()
    return code
  })
  if (new Set(codes).size !== codes.length)
    throw new ToolError("Each module can only be listed once.")

  const config: GenerationConfig = {
    ...DEFAULT_GENERATION_CONFIG,
    // The website shows its 8am to 10pm default. Here it would silently rule out
    // modules with later classes, so only a time the student gives counts.
    dayStartTime: 0,
    dayEndTime: 2359,
    ...sanitiseGenerationConfig(args.config)
  }
  if (hhmmToMinutes(config.dayEndTime) <= hhmmToMinutes(config.dayStartTime))
    throw new ToolError("dayEndTime must be later than dayStartTime.")

  const [loaded, exams] = await Promise.all([
    Promise.all(codes.map((code) => data.loadIndexes(code))),
    data.loadExams()
  ])
  const all: Record<string, Indexes> = {}
  const notOffered: string[] = []
  codes.forEach((code, i) => {
    const indexes = loaded[i]
    if (indexes && Object.keys(indexes).length > 0) all[code] = indexes
    else notOffered.push(code)
  })
  const semester = `${latestYear};${latestSemester}`
  if (notOffered.length > 0)
    throw new ToolError(
      `No class indexes in ${semester} for ${notOffered.join(", ")}. Leave them out or check the codes with search_modules.`
    )
  for (const [code, index] of Object.entries(locked)) {
    if (!Object.hasOwn(all[code], index))
      throw new ToolError(`${code} has no index ${index} in ${semester}.`)
  }

  // Fewest indexes first, so a dead end shows up before the search fans out.
  const order = [...codes].sort(
    (a, b) =>
      (locked[a] ? 1 : Object.keys(all[a]).length) -
      (locked[b] ? 1 : Object.keys(all[b]).length)
  )
  const { combinations, truncated } = generateCombinations(order, all, config, {
    maxResults: PLAN_CANDIDATES,
    lockedModules: Object.keys(locked),
    currentTimetable: locked,
    uniqueTimeslotsOnly: true,
    timeBudgetMs: 700,
    maxSteps: MCP_PLAN_MAX_STEPS
  })

  const base = {
    semester,
    found: combinations.length,
    searchedEverything: !truncated,
    exams: codes.map((code) => ({
      code,
      date: exams[code]?.date ?? null,
      start: exams[code]?.start_time ?? null,
      end: exams[code]?.end_time ?? null
    })),
    // Indexes do not change exams, so a clash here affects every option.
    examClashes: findExamClashes(exams, codes).clashes,
    url: page("/timetable")
  }
  if (combinations.length === 0) {
    return {
      ...base,
      options: [],
      note: truncated
        ? "The search stopped before finding an option. Try fewer modules or fix some indexes."
        : "No clash-free combination meets these preferences. Relax the config or drop a module. Classes at the same time count as a clash even if they run in different teaching weeks, so check the weeks in get_module_indexes before ruling the modules out."
    }
  }
  const limit = limitOf(
    args.maxResults,
    MCP_PLAN_DEFAULT_RESULTS,
    MCP_PLAN_MAX_RESULTS
  )
  return {
    ...base,
    options: combinations.slice(0, limit).map((c, i) => ({
      rank: i + 1,
      freeDays: c.freeDays,
      daysWithClass: c.daysWithClass,
      modules: codes.map((code) => ({
        code,
        index: c.timetable[code],
        slots: all[code][c.timetable[code]].map(describeSlot)
      })),
      link: buildShareLink(siteConfig.url, c.timetable, [])
    })),
    note: `${truncated ? "The search stopped early, so better options may exist: fix some indexes or add limits to search the rest. " : ""}Give the student the link to open an option in NTUMods. If examClashes is not empty, tell the student first: no choice of index avoids it. Preferred free days are ranked, not guaranteed. Vacancies are not checked: use get_vacancies. Other indexes can have the same class times, so check get_module_indexes if one is full. Registration happens in STARS.`
  }
}

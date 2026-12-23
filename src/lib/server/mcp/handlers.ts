// The code behind each /mcp tool. All I/O comes in through `deps`, so the
// handlers run (and are tested) without a worker. Memoised files live in the
// closure: create the handlers once per isolate, not once per request.

import { siteConfig } from "@/config/site"
import {
  MCP_EXAMS_DEFAULT_LIMIT,
  MCP_EXAMS_MAX_LIMIT,
  MCP_SEARCH_DEFAULT_LIMIT,
  MCP_SEARCH_MAX_LIMIT
} from "@/lib/mcp/limits"
import type { AllModule } from "@/types/mods"
import {
  examResult,
  filterExams,
  listSemestersResult,
  moduleIndexesResult,
  moduleNotFound,
  programmeAuToolResult,
  searchModuleList,
  vacancyToolResult
} from "@/lib/mcp/shared"
import {
  academicCalendarResult,
  cgpaTargetsResult,
  degreeProgressResult,
  fgoRulesResult,
  planTimetableResult,
  projectCgpaResult
} from "@/lib/mcp/student-tools"
import {
  limitOf,
  moduleCode,
  queryOf,
  searchFilters,
  semesterOf,
  type Args
} from "@/lib/mcp/validate"
import { toModuleJson } from "@/lib/module-json"
import { CODE_QUERY_RE } from "@/lib/module-search"
import { latestSemester, latestYear } from "@/lib/semesters"
import type { ModuleFullSnapshot } from "@/lib/server/edge/get-module-snapshot"
import type { VacancyFeed } from "@/lib/vacancy/feed"
import { ToolError } from "@/lib/webmcp/core"
import { optimiseFgo } from "@/lib/webmcp/optimise-fgo"

export interface McpDeps {
  /** Parsed JSON of a static file under /data/api, or null if it does not exist. */
  loadAsset(path: string): Promise<unknown | null>
  getKnownCodes(): Promise<Set<string> | null>
  getLatestModuleSnapshot(code: string): Promise<ModuleFullSnapshot | null>
  getModuleIndexes(
    code: string,
    year: string,
    semester: string
  ): Promise<Record<string, Index[]> | null>
  /** The newest vacancy reading for every course, from D1. */
  getVacancyFeed(): Promise<VacancyFeed>
  /** Shared edge cache for D1 results. Values are JSON. */
  cache: {
    get(key: string): Promise<unknown | undefined>
    put(key: string, value: unknown, cacheControl?: string): Promise<void>
  }
}

const SITE = siteConfig.url
const UNAVAILABLE = "The module service is unavailable. Try again shortly."
const NEGATIVE_CACHE_CONTROL = "public, max-age=3600, s-maxage=3600"
const NEGATIVE_TTL_MS = 60 * 60_000
const L1_MAX_ENTRIES = 200

export function createMcpHandlers(deps: McpDeps) {
  // One promise per file. A failed load is dropped so the next call retries.
  // Required assets also drop a resolved null instead of sticking at null.
  // Only the files in the plan are kept: semester indexes (about 1.2 MB each)
  // are never held, they come from D1 per module instead.
  const files = new Map<string, Promise<unknown>>()
  const memo = <T>(path: string, cacheNull = true): Promise<T> => {
    let hit = files.get(path)
    if (!hit) {
      hit = deps
        .loadAsset(path)
        .then((value) => {
          if (value === null && !cacheNull) files.delete(path)
          return value
        })
        .catch((e) => {
          files.delete(path)
          throw e
        })
      files.set(path, hit)
    }
    return hit as Promise<T>
  }

  const loadModules = async () => {
    const data = await memo<{ modules: AllModule[] } | null>(
      "/data/api/modules.json",
      false
    )
    if (!data) throw new ToolError("The module list is unavailable.")
    return data.modules
  }

  const loadExams = async (year: string, semester: string) =>
    (await memo<Record<string, Exam> | null>(
      `/data/api/exams/${year}_${semester}.json`
    )) ?? {}

  // About 0.75 MB of descriptions. Loaded on the first call whose query is not
  // code-shaped or that filters by topic, never for a code query. Optional:
  // failure degrades to code + title search instead of failing the tool call.
  const loadDescriptions = async () => {
    try {
      return (
        await memo<{
          semester: string
          modules: Record<string, [string, string]>
        } | null>(`/data/api/search/${latestYear}_${latestSemester}.json`)
      )?.modules
    } catch (error) {
      console.error("[mcp] search descriptions unavailable", error)
      return undefined
    }
  }

  // The data version comes from the static asset written at build time. Code
  // deploys keep the same version, so they keep their cache entries; a data
  // refresh changes it, so old D1 entries are missed straight away. Missing or
  // unreadable (dev, tests) falls back to "dev".
  let dataVersion: Promise<string> | null = null
  const getDataVersion = (): Promise<string> => {
    if (!dataVersion) {
      const load = memo<{ version?: unknown } | null>(
        "/data-version.json",
        false
      )
        .then((doc) => {
          const version = doc?.version
          return typeof version === "string" && version.length > 0
            ? version
            : "dev"
        })
        .catch(() => {
          dataVersion = null
          return "dev"
        })
      dataVersion = load
    }
    return dataVersion
  }

  // Bounded in-isolate LRU cache in front of the shared edge cache.
  const l1 = new Map<string, { value: unknown; expiresAt?: number }>()
  const isExpired = (e: { expiresAt?: number }) =>
    e.expiresAt !== undefined && Date.now() >= e.expiresAt

  const l1Get = (key: string) => {
    const entry = l1.get(key)
    if (!entry) return undefined
    l1.delete(key)
    if (isExpired(entry)) return undefined
    l1.set(key, entry)
    return entry
  }

  const l1Set = (
    key: string,
    entry: { value: unknown; expiresAt?: number }
  ) => {
    l1.delete(key)
    l1.set(key, entry)
    if (l1.size > L1_MAX_ENTRIES) l1.delete(l1.keys().next().value!)
  }

  const retryOnce = async <T>(fn: () => Promise<T>, label: string) => {
    try {
      return await fn()
    } catch {
      try {
        return await fn()
      } catch (error) {
        console.error(`[mcp] ${label} failed`, error)
        throw new ToolError(UNAVAILABLE)
      }
    }
  }

  const readVacancyFeed = () => retryOnce(deps.getVacancyFeed, "vacancy read")

  /** Read through the L1 and edge caches. Absent results are cached for an hour. */
  async function cached<T>(key: string, load: () => Promise<T | null>) {
    const cacheKey = `${SITE}/mcp-cache/${await getDataVersion()}/${key}`
    const l1Hit = l1Get(cacheKey)
    if (l1Hit) return l1Hit.value as T | null
    let hit: { value: T | null; expiresAt?: number } | undefined
    try {
      hit = (await deps.cache.get(cacheKey)) as typeof hit
    } catch (error) {
      console.error("[mcp] cache read failed", error)
    }
    if (hit && !isExpired(hit)) {
      l1Set(
        cacheKey,
        hit.expiresAt !== undefined
          ? { value: hit.value, expiresAt: hit.expiresAt }
          : { value: hit.value }
      )
      return hit.value
    }
    const value = await retryOnce(load, "database read")
    const entry =
      value === null
        ? { value: null, expiresAt: Date.now() + NEGATIVE_TTL_MS }
        : { value }
    l1Set(cacheKey, entry)
    try {
      await (value === null
        ? deps.cache.put(cacheKey, entry, NEGATIVE_CACHE_CONTROL)
        : deps.cache.put(cacheKey, entry))
    } catch (error) {
      console.error("[mcp] cache write failed", error)
    }
    return value
  }

  const loadIndexes = (code: string, year: string, semester: string) =>
    cached(`indexes/${code}/${year}_${semester}`, async () => {
      const r = await deps.getModuleIndexes(code, year, semester)
      return r && Object.keys(r).length > 0 ? r : null
    })

  return {
    list_semesters: listSemestersResult,

    search_modules: async (args: Args) => {
      const {
        category,
        level,
        school,
        au,
        noExam,
        noPrerequisites,
        passFail,
        topic
      } = searchFilters(args)
      const query = queryOf(args.query)
      const wantsDescriptions =
        topic !== undefined || (query !== "" && !CODE_QUERY_RE.test(query))
      const [modules, descriptions] = await Promise.all([
        loadModules(),
        wantsDescriptions ? loadDescriptions() : Promise.resolve(undefined)
      ])
      return searchModuleList(
        modules,
        {
          query,
          category,
          school,
          level,
          au,
          noExam,
          noPrerequisites,
          passFail,
          topic,
          currentOnly: args.currentSemesterOnly !== false,
          limit: limitOf(
            args.limit,
            MCP_SEARCH_DEFAULT_LIMIT,
            MCP_SEARCH_MAX_LIMIT
          )
        },
        SITE,
        descriptions
      )
    },

    get_module: async (args: Args) => {
      const code = moduleCode(args)
      const [known] = await Promise.all([
        deps.getKnownCodes(),
        getDataVersion()
      ])
      if (known && !known.has(code)) return moduleNotFound(code)
      const record = await cached(`module/${code}`, async () => {
        const snapshot = await deps.getLatestModuleSnapshot(code)
        return snapshot ? toModuleJson(snapshot) : null
      })
      if (!record) return moduleNotFound(code)
      return record
    },

    get_module_indexes: async (args: Args) => {
      const code = moduleCode(args)
      const { year, semester } = semesterOf(args)
      const semesterLabel = `${year};${semester}`
      const [known] = await Promise.all([
        deps.getKnownCodes(),
        getDataVersion()
      ])
      if (known && !known.has(code)) {
        return moduleIndexesResult(
          code,
          semesterLabel,
          null,
          moduleNotFound(code).note
        )
      }
      const moduleIndexes = await loadIndexes(code, year, semester)
      return moduleIndexesResult(code, semesterLabel, moduleIndexes)
    },

    get_vacancies: async (args: Args) => {
      const code = moduleCode(args)
      return vacancyToolResult(await readVacancyFeed(), code)
    },

    get_exam: async (args: Args) => {
      const code = moduleCode(args)
      const { year, semester } = semesterOf(args)
      const semesterLabel = `${year};${semester}`
      const exam = (await loadExams(year, semester))[code]
      return examResult(code, semesterLabel, exam)
    },

    list_exams: async (args: Args) => {
      const { year, semester } = semesterOf(args)
      return {
        semester: `${year};${semester}`,
        ...filterExams(Object.values(await loadExams(year, semester)), {
          query: queryOf(args.query),
          date: String(args.date ?? ""),
          limit: limitOf(
            args.limit,
            MCP_EXAMS_DEFAULT_LIMIT,
            MCP_EXAMS_MAX_LIMIT
          )
        })
      }
    },

    get_programme_au: programmeAuToolResult,
    check_degree_progress: degreeProgressResult,

    plan_timetable: (args: Args) =>
      planTimetableResult(args, {
        // Unknown codes never reach the database or its cache.
        loadIndexes: async (code) => {
          const known = await deps.getKnownCodes()
          if (known && !known.has(code)) return null
          return loadIndexes(code, latestYear, latestSemester)
        },
        loadExams: () => loadExams(latestYear, latestSemester)
      }),

    get_academic_calendar: () => academicCalendarResult(),
    calculate_cgpa_targets: cgpaTargetsResult,
    project_cgpa: projectCgpaResult,
    get_fgo_rules: fgoRulesResult,
    optimise_fgo: optimiseFgo
  }
}

export type McpHandlers = ReturnType<typeof createMcpHandlers>

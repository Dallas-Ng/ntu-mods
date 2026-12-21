// The code behind each /mcp tool. All I/O comes in through `deps`, so the
// handlers run (and are tested) without a worker. Memoised files live in the
// closure: create the handlers once per isolate, not once per request.

import SEMESTERS from "@/data/api/semesters.json"

import { siteConfig } from "@/config/site"
import {
  MCP_EXAMS_DEFAULT_LIMIT,
  MCP_EXAMS_MAX_LIMIT,
  MCP_SEARCH_DEFAULT_LIMIT,
  MCP_SEARCH_MAX_LIMIT
} from "@/lib/mcp/limits"
import type { AllModule } from "@/types/mods"
import {
  describeSlot,
  filterExams,
  searchModuleList,
  vacancyResult
} from "@/lib/mcp/shared"
import {
  limitOf,
  moduleCode,
  programmeAuArgs,
  queryOf,
  searchFilters,
  semesterOf,
  type Args
} from "@/lib/mcp/validate"
import { toModuleJson } from "@/lib/module-json"
import {
  computeBucketTargets,
  getProgrammeAuCohort,
  getProgrammeAuCohorts,
  getProgrammeById,
  searchProgrammes,
  type ProgrammeAuEntry
} from "@/lib/programme-au"
import { CODE_QUERY_RE } from "@/lib/module-search"
import { latestSemester, latestYear } from "@/lib/semesters"
import type { ModuleFullSnapshot } from "@/lib/server/edge/get-module-snapshot"
import { VACANCY_INFO } from "@/lib/vacancy/format"
import type { VacancyFeed } from "@/lib/vacancy/feed"
import { ToolError } from "@/lib/webmcp/core"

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
const MODULE_NOT_FOUND_NOTE = (code: string) =>
  `No module ${code} exists in the NTU data. Use search_modules to find related codes.`

const programmeAuJson = (
  entry: ProgrammeAuEntry,
  noPhysics: boolean,
  includeYears: boolean
) => ({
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
})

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

  return {
    list_semesters: () => ({
      current: `${latestYear};${latestSemester}`,
      semesters: SEMESTERS.map((s) => ({ code: s.code, name: s.name }))
    }),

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
      if (known && !known.has(code)) {
        return { code, found: false, note: MODULE_NOT_FOUND_NOTE(code) }
      }
      const record = await cached(`module/${code}`, async () => {
        const snapshot = await deps.getLatestModuleSnapshot(code)
        return snapshot ? toModuleJson(snapshot) : null
      })
      if (!record) {
        return { code, found: false, note: MODULE_NOT_FOUND_NOTE(code) }
      }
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
        return {
          code,
          semester: semesterLabel,
          offered: false,
          indexCount: 0,
          indexes: [],
          note: MODULE_NOT_FOUND_NOTE(code)
        }
      }
      const moduleIndexes = await cached(
        `indexes/${code}/${year}_${semester}`,
        async () => {
          const r = await deps.getModuleIndexes(code, year, semester)
          return r && Object.keys(r).length > 0 ? r : null
        }
      )
      if (!moduleIndexes || Object.keys(moduleIndexes).length === 0) {
        return {
          code,
          semester: semesterLabel,
          offered: false,
          indexCount: 0,
          indexes: [],
          note: `${code} has no indexes in ${semesterLabel}.`
        }
      }
      return {
        code,
        semester: semesterLabel,
        offered: true,
        indexCount: Object.keys(moduleIndexes).length,
        indexes: Object.entries(moduleIndexes).map(([index, slots]) => ({
          index,
          slots: slots.map(describeSlot)
        }))
      }
    },

    get_vacancies: async (args: Args) => {
      const code = moduleCode(args)
      const feed = await readVacancyFeed()
      const result = vacancyResult(feed, code)
      if (!result) {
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
      return { ...result, available: true }
    },

    get_exam: async (args: Args) => {
      const code = moduleCode(args)
      const { year, semester } = semesterOf(args)
      const semesterLabel = `${year};${semester}`
      const exam = (await loadExams(year, semester))[code]
      if (!exam) {
        return {
          code,
          semester: semesterLabel,
          hasExam: false,
          venue: "not published in this data",
          note: `${code} has no exam listed for ${semesterLabel}.`
        }
      }
      return {
        code,
        semester: semesterLabel,
        hasExam: true,
        ...exam,
        venue: "not published in this data"
      }
    },

    list_exams: async (args: Args) => {
      const { year, semester } = semesterOf(args)
      return {
        semester: `${year};${semester}`,
        ...filterExams(Object.values(await loadExams(year, semester)), {
          query: queryOf(args.query),
          date: String(args.date ?? "").slice(0, 40),
          limit: limitOf(
            args.limit,
            MCP_EXAMS_DEFAULT_LIMIT,
            MCP_EXAMS_MAX_LIMIT
          )
        })
      }
    },

    get_programme_au: async (args: Args) => {
      const { query, id, category, cohort, noPhysics, limit } =
        programmeAuArgs(args)
      const availableCohorts = getProgrammeAuCohorts()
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
      const includeYears = Boolean(id) || matched.length <= 3
      const shown = matched.slice(0, limit)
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
          programmeAuJson(entry, noPhysics, includeYears)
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
  }
}

export type McpHandlers = ReturnType<typeof createMcpHandlers>

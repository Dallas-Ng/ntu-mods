// Single typed registry of NTUMods' public API, data-file, MCP and discovery
// surfaces. Pure constants only (no data, D1, node:fs or import.meta.glob
// imports) so Astro pages, OpenAPI, the Markdown build under plain tsx, and
// policy tests can all read it safely.
//
// Every key is required; use `null` to deliberately opt a surface out of a
// consumer so adding a new surface fails `tsc` until every slot is decided.

import {
  ON_DEMAND_CACHE_CONTROL,
  ON_DEMAND_CACHE_COPY,
  VACANCY_CACHE_CONTROL,
  VACANCY_CACHE_COPY
} from "@/lib/edge-cache"
import {
  MAX_BODY_KB,
  MCP_EXAMS_MAX_LIMIT,
  MCP_RATE_LIMIT_PER_MIN,
  MCP_SEARCH_MAX_LIMIT,
  MODULE_API_RATE_LIMIT_PER_MIN
} from "@/lib/mcp/limits"
import { MCP_TOPICS } from "@/lib/mcp/topics"

type RateLimitSpec =
  | { readonly shared: "module-api" }
  | { readonly limit: string; readonly whenExceeded: string }

type FreshnessStat = { readonly label: string; readonly order: number }

export interface PublicSurface {
  readonly id: string
  readonly kind: "rest" | "files" | "mcp" | "discovery"
  readonly name: string
  /** Canonical path (also the OpenAPI path key for `kind: "rest"`). */
  readonly path: string
  /** Route file relative to src/astro/pages/api/, or null if not under /api/. */
  readonly routeFile: string | null
  /** OpenAPI tag name owned by this surface's docs page, or null. */
  readonly openApiGroup: string | null
  /** True if docsHref is the canonical page for openApiGroup. */
  readonly primaryForGroup: boolean
  readonly docsHref: string
  /** One-line description for "Choose a surface" on /developers/api. */
  readonly bestFor: string
  readonly cors: boolean
  readonly rateLimit: RateLimitSpec | null
  /**
   * Caching and source details for /developers/status and
   * /developers/freshness.
   */
  readonly caching: {
    readonly readsFrom: string
    readonly summary: string
    /** Cache-Control header value for /developers/status, or null if not cached. */
    readonly cacheControl: string | null
  } | null
  readonly freshnessStat: FreshnessStat | null
  readonly aiCatalog: {
    readonly id: string
    readonly type: string
    readonly examplePath: string
    readonly displayName: string
    readonly description: string
    readonly tags: readonly string[]
    readonly representativeQueries: readonly string[]
  } | null
  /** Short clause for llms.md (supports `{url}` placeholder), or null. */
  readonly llmsSummary: string | null
}

const ON_DEMAND_CACHING = `Browsers keep it for ${ON_DEMAND_CACHE_COPY.browser}, and the edge for ${ON_DEMAND_CACHE_COPY.edge}. A stale copy can be served for ${ON_DEMAND_CACHE_COPY.stale} while a fresh one loads. A deploy that changes course data clears the edge copy.`

export const PUBLIC_SURFACES = [
  {
    id: "data-files",
    kind: "files",
    name: "JSON files",
    path: "/data/api/*",
    routeFile: null,
    openApiGroup: "Public data",
    primaryForGroup: true,
    docsHref: "/developers/api/files",
    bestFor:
      "Whole-dataset downloads for modules, indexes, exams, the academic calendar and programme AU requirements.",
    cors: true,
    rateLimit: {
      limit:
        "No fixed limit. They are static files served with their own cache headers, so download each one once.",
      whenExceeded: "Heavy use may be blocked"
    },
    caching: {
      readsFrom: "Built with the site as static files.",
      summary:
        "Static files with a short-lived copy, background refresh, and an `X-Data-Version` header (on `200` and `304`) that changes whenever any published data file changes. Store `X-Data-Version` to skip re-downloading while it stays the same.",
      cacheControl: "public, max-age=300, stale-while-revalidate=604800"
    },
    freshnessStat: null,
    aiCatalog: null,
    llmsSummary: null
  },
  {
    id: "modules-api",
    kind: "rest",
    name: "Module API",
    path: "/api/modules/{code}",
    routeFile: "modules/[code].ts",
    openApiGroup: "Modules",
    primaryForGroup: true,
    docsHref: "/developers/api/modules",
    bestFor:
      "One module by code, including its title, AU, prerequisites and exam.",
    cors: true,
    rateLimit: { shared: "module-api" },
    caching: {
      readsFrom: "The database, kept in step with the files.",
      summary: ON_DEMAND_CACHING,
      cacheControl: ON_DEMAND_CACHE_CONTROL
    },
    freshnessStat: { label: "Modules offered", order: 10 },
    aiCatalog: {
      id: "module-api",
      type: "application/json",
      examplePath: "/api/modules/SC1003",
      displayName: "Module record API",
      description:
        "GET /api/modules/{code} returns one NTU module as JSON: description, AU, prerequisites, exclusions, restrictions and exam. The URL shown is an example; replace SC1003 with any module code. No authentication, CORS open, read-only. Please cache responses and keep to a modest request rate; excessive use returns 429 with a Retry-After header.",
      tags: ["api", "modules", "ntu"],
      representativeQueries: [
        "How do I fetch the NTU SC1003 module record as JSON?",
        "Where can I look up the prerequisites and exclusions for an NTU module by code?"
      ]
    },
    llmsSummary:
      "GET /api/modules/{code} returns one module as JSON (example: [SC1003]({url}/api/modules/SC1003))"
  },
  {
    id: "vacancies-api",
    kind: "rest",
    name: "Vacancies API",
    path: "/api/vacancies",
    routeFile: "vacancies.ts",
    openApiGroup: "Vacancies",
    primaryForGroup: true,
    docsHref: "/developers/api/vacancies",
    bestFor:
      "Index vacancies and waitlist lengths for the current registration period.",
    cors: true,
    rateLimit: {
      limit: `No fixed request limit. Each response is cached for ${VACANCY_CACHE_COPY} at the edge, so repeated calls cost little.`,
      whenExceeded: "Heavy use may be blocked"
    },
    caching: {
      readsFrom: "The latest results from the vacancy sweep.",
      summary: `Browsers and the edge keep it for ${VACANCY_CACHE_COPY}. The edge reads the database at most once per ${VACANCY_CACHE_COPY.replace(/^a /, "")}.`,
      cacheControl: VACANCY_CACHE_CONTROL
    },
    freshnessStat: null,
    aiCatalog: {
      id: "vacancies-api",
      type: "application/json",
      examplePath: "/api/vacancies",
      displayName: "Index vacancies API",
      description:
        "GET /api/vacancies returns index vacancies and waitlist lengths for every NTU module in the active registration semester as JSON, refreshed from NTU's public vacancy page. No authentication, CORS open, read-only. Numbers can lag STARS.",
      tags: ["api", "vacancies", "stars", "ntu"],
      representativeQueries: [
        "How many vacancies and waitlisted students does SC1003 have?",
        "Where can I fetch NTU class index vacancy counts as JSON?"
      ]
    },
    llmsSummary: "GET /api/vacancies returns live index vacancy counts"
  },
  {
    id: "programme-au-api",
    kind: "rest",
    name: "Programme AU API",
    path: "/api/programme-au",
    routeFile: "programme-au.ts",
    openApiGroup: "Public data",
    primaryForGroup: false,
    docsHref: "/developers/api/files#getProgrammeAu",
    bestFor:
      "Programme AU requirements by intake cohort, filtered by query, category or programme id.",
    cors: true,
    rateLimit: { shared: "module-api" },
    caching: {
      readsFrom:
        "Bundled cohort files, kept in step with the public data files.",
      summary: ON_DEMAND_CACHING,
      cacheControl: ON_DEMAND_CACHE_CONTROL
    },
    freshnessStat: { label: "Programmes with AU requirements", order: 40 },
    aiCatalog: {
      id: "programme-au-api",
      type: "application/json",
      examplePath: "/api/programme-au",
      displayName: "Programme AU requirements API",
      description:
        "GET /api/programme-au returns NTU programme AU requirements by cohort as JSON, with totals and year-by-year breakdowns. Filter by cohort, query, category or noPhysics, or pass id for one programme. The AI tools expose the same data as get_programme_au. No authentication, CORS open, read-only. Please cache responses and keep to a modest request rate; excessive use returns 429 with a Retry-After header.",
      tags: ["api", "programmes", "au", "ntu"],
      representativeQueries: [
        "What are the AU requirements for the NTU Aerospace Engineering programme?",
        "How many core and BDE AUs does an NTU Accountancy degree need?"
      ]
    },
    llmsSummary:
      "GET /api/programme-au returns NTU programme AU requirements by cohort"
  },
  {
    id: "mcp",
    kind: "mcp",
    name: "MCP server",
    path: "/mcp",
    routeFile: null,
    openApiGroup: null,
    primaryForGroup: false,
    docsHref: "/developers/mcp",
    bestFor: `Letting an AI assistant query ${MCP_TOPICS}.`,
    cors: false,
    rateLimit: {
      limit: `${MCP_RATE_LIMIT_PER_MIN.toLocaleString("en-US")} requests a minute from one address. A body over ${MAX_BODY_KB} KB is refused, and results are capped at ${MCP_SEARCH_MAX_LIMIT} modules or ${MCP_EXAMS_MAX_LIMIT} exams.`,
      whenExceeded: "`429` with `Retry-After`"
    },
    caching: {
      readsFrom:
        "Both: the files for search, exams and the latest indexes, the database for the rest.",
      summary:
        "Lookups share the module API cache, and list answers come from the files. The two sources can disagree for a few minutes after a refresh, and every answer names its semester.",
      cacheControl: null
    },
    freshnessStat: null,
    aiCatalog: {
      id: "mcp-server",
      type: "application/mcp-server-card+json",
      examplePath: "/mcp/server-card",
      displayName: "NTUMods MCP server",
      description:
        "Connection details for the public, read-only MCP server. It provides tools to list semesters, search modules, and read module records, class indexes, vacancies, exams and programme AU requirements (get_programme_au), and to plan timetables, compare programmes, check degree progress, plan CGPA and choose FGO (S/U) modules.",
      tags: ["mcp", "tools", "modules", "ntu"],
      representativeQueries: [
        "How do I connect an MCP client to NTUMods?",
        "Which MCP tools can look up NTU module prerequisites?",
        "Which modules should I S/U at NTU?",
        "Which NTU indexes fit together without clashing?"
      ]
    },
    llmsSummary: null
  },
  {
    id: "discovery",
    kind: "discovery",
    name: "AI discovery files",
    path: "/.well-known/*",
    routeFile: null,
    openApiGroup: "Discovery",
    primaryForGroup: true,
    docsHref: "/developers/discovery",
    bestFor:
      "Plain files that point crawlers and AI tools to the public data and OpenAPI description.",
    cors: true,
    rateLimit: null,
    caching: null,
    freshnessStat: null,
    aiCatalog: null,
    llmsSummary: null
  }
] as const satisfies readonly PublicSurface[]

export interface OpenDataFile {
  readonly id: string
  /** Display path on /developers/api/files. */
  readonly path: string
  /** Exact path key in src/lib/openapi.ts. */
  readonly openApiPath: string
  /** What the file holds (supports `{earliestYear}`). */
  readonly what: string
  /** Shape description for /developers/api/files. */
  readonly shape: string
  /** Download anchor id on /developers/api/files, or null if omitted. */
  readonly downloadId: string | null
  readonly freshnessStat: FreshnessStat | null
  /** AI catalog metadata, or null if not listed separately. */
  readonly aiCatalog: {
    readonly id: string
    readonly tags: readonly string[]
    readonly representativeQueries: readonly string[]
  } | null
}

export const OPEN_DATA_FILES = [
  {
    id: "modules",
    path: "/data/api/modules.json",
    openApiPath: "/data/api/modules.json",
    what: "Every module since {earliestYear}, one summary row each, with its latest offering.",
    shape: "An object with a list called modules.",
    downloadId: "module-summaries",
    freshnessStat: null,
    aiCatalog: {
      id: "modules-dataset",
      tags: ["dataset", "modules", "ntu"],
      representativeQueries: [
        "Where can I download the full NTU module catalogue?",
        "How do I get module codes, titles and academic units in bulk?"
      ]
    }
  },
  {
    id: "indexes",
    path: "/data/api/indexes/{year_semester}.json",
    openApiPath: "/data/api/indexes/{semester}.json",
    what: "Every class index in one semester.",
    shape: "Module code, then index number, then a list of class slots.",
    downloadId: "class-indexes",
    freshnessStat: { label: "Class indexes", order: 20 },
    aiCatalog: {
      id: "indexes-dataset",
      tags: ["dataset", "timetable", "ntu"],
      representativeQueries: [
        "Where can I download this semester's NTU class indexes?",
        "Which dataset lists NTU class times and venues by module and index?"
      ]
    }
  },
  {
    id: "exams",
    path: "/data/api/exams/{year_semester}.json",
    openApiPath: "/data/api/exams/{semester}.json",
    what: "The exam timetable for one semester.",
    shape: "Module code, then one exam.",
    downloadId: "exam-timetable",
    freshnessStat: { label: "Exams", order: 30 },
    aiCatalog: {
      id: "exams-dataset",
      tags: ["dataset", "exams", "ntu"],
      representativeQueries: [
        "Where can I download the latest NTU exam timetable as JSON?",
        "Which dataset lists exam dates and durations by NTU module code?"
      ]
    }
  },
  {
    id: "calendar",
    path: "/data/api/calendar.json",
    openApiPath: "/data/api/calendar.json",
    what: "The NTU academic calendar: teaching weeks, recess, exam weeks, holidays and no-class days.",
    shape:
      "Academic year, then its semesters, holidays and events. Dates are YYYY-MM-DD.",
    downloadId: "academic-calendar",
    freshnessStat: null,
    aiCatalog: {
      id: "academic-calendar",
      tags: ["dataset", "calendar", "ntu"],
      representativeQueries: [
        "When is recess week at NTU?",
        "What are the NTU semester dates?"
      ]
    }
  },
  {
    id: "programme-au-cohorts",
    path: "/data/api/programme-au/cohorts.json",
    openApiPath: "/data/api/programme-au/cohorts.json",
    what: "Every published Programme AU Requirements cohort, newest first, with programme and TBC counts.",
    shape: "A list of cohort metadata objects.",
    downloadId: null,
    freshnessStat: null,
    aiCatalog: null
  },
  {
    id: "programme-au",
    path: "/data/api/programme-au/{cohort}.json",
    openApiPath: "/data/api/programme-au/{cohort}.json",
    what: "Academic unit requirements for every NTU degree programme in one cohort, from NTU's published PDF.",
    shape:
      "Cohort metadata, footnotes, then programmes with totals and year-by-year AU breakdowns.",
    downloadId: "programme-au",
    freshnessStat: null,
    aiCatalog: {
      id: "programme-au-dataset",
      tags: ["dataset", "programmes", "au", "ntu"],
      representativeQueries: [
        "Where can I download the NTU programme AU requirements dataset?",
        "Which dataset lists AU requirements by NTU degree programme and year?"
      ]
    }
  }
] as const satisfies readonly OpenDataFile[]

/**
 * Non-public route files under src/astro/pages/api/ that are deliberately
 * excluded from PUBLIC_SURFACES. Enforced by
 * tests/policy/api-surfaces.test.ts.
 */
export const INTERNAL_API_ROUTES: Readonly<Record<string, string>> = {
  "archive-health.ts": "Internal health probe for the archive worker.",
  "article-views.ts": "First-party article view counter.",
  "consent-region.ts": "Per-visitor consent region check.",
  "feedback.ts": "First-party feedback form submission.",
  "vacancy-history.ts": "Internal demand-history series for module pages.",
  "walk.ts": "First-party campus walking-route proxy."
}

/**
 * Top-level files/folders emitted under public/data/api/ by
 * scripts/build-static-data.mts that are first-party only (not open data).
 */
export const INTERNAL_DATA_FILES: Readonly<Record<string, string>> = {
  "module-codes.json":
    "Code list used by /api/modules and /api/vacancy-history to reject unknown codes before querying D1.",
  "random-samples.json": "Sampled timetable slots for the settings preview.",
  search: "Lazy non-code module search descriptions for /mods and MCP.",
  "status.json": "Site coverage counts for the navbar semester status popover."
}

type StatEntry = {
  readonly id: string
  readonly freshnessStat: FreshnessStat | null
}
type WithStat<T extends StatEntry> = Extract<
  T,
  { readonly freshnessStat: FreshnessStat }
>

const hasStat = <T extends StatEntry>(item: T): item is WithStat<T> =>
  item.freshnessStat !== null

export type FreshnessStatId =
  | WithStat<(typeof PUBLIC_SURFACES)[number]>["id"]
  | WithStat<(typeof OPEN_DATA_FILES)[number]>["id"]

export type DownloadableDataFileId = Extract<
  (typeof OPEN_DATA_FILES)[number],
  { readonly downloadId: string }
>["id"]

export type AiCatalogDataFileId = Extract<
  (typeof OPEN_DATA_FILES)[number],
  { readonly aiCatalog: NonNullable<OpenDataFile["aiCatalog"]> }
>["id"]

/** Table label used on /developers/status and /developers/freshness. */
export const surfaceTableLabel = (surface: PublicSurface) =>
  `${surface.kind === "files" ? "Data files" : surface.name}, \`${surface.path}\``

const formatPathList = (paths: string[]) => {
  const coded = paths.map((p) => `\`${p}\``)
  return coded.length > 1
    ? `${coded.slice(0, -1).join(", ")} and ${coded[coded.length - 1]}`
    : (coded[0] ?? "")
}

/**
 * Resolved rate-limit row copy for /developers/status, deriving shared peers
 * automatically.
 */
export function formatRateLimit(surface: PublicSurface): {
  limit: string
  whenExceeded: string
} | null {
  if (!surface.rateLimit) return null
  if (!("shared" in surface.rateLimit)) return surface.rateLimit
  const { shared } = surface.rateLimit
  const peers = PUBLIC_SURFACES.filter(
    (s) =>
      s.id !== surface.id &&
      s.rateLimit !== null &&
      "shared" in s.rateLimit &&
      s.rateLimit.shared === shared
  ).map((s) => s.path)
  const sharedNote = peers.length
    ? ` (shared with ${formatPathList(peers)})`
    : ""
  return {
    limit: `${MODULE_API_RATE_LIMIT_PER_MIN} requests a minute from one address${sharedNote}, counted per Cloudflare location. Cached responses do not count.`,
    whenExceeded: "`429` with `Retry-After`"
  }
}

/**
 * Every surface or dataset that declares an "At a glance" stat on
 * /developers/freshness.
 */
export const FRESHNESS_STAT_SPECS: readonly {
  readonly id: FreshnessStatId
  readonly label: string
  readonly order: number
}[] = [...PUBLIC_SURFACES.filter(hasStat), ...OPEN_DATA_FILES.filter(hasStat)]
  .map((item) => ({
    id: item.id,
    label: item.freshnessStat.label,
    order: item.freshnessStat.order
  }))
  .sort((a, b) => a.order - b.order)

/** OpenAPI tag -> canonical docs page path, derived from PUBLIC_SURFACES. */
export const API_GROUP_PAGES: Readonly<Record<string, string>> =
  Object.fromEntries(
    PUBLIC_SURFACES.flatMap((s) =>
      s.primaryForGroup && s.openApiGroup
        ? [[s.openApiGroup, s.docsHref] as const]
        : []
    )
  )

/** Docs page path -> OpenAPI tag names it renders, for the Markdown build. */
export const API_PAGE_GROUPS: Readonly<Record<string, readonly string[]>> = {
  "/developers/api": [],
  ...Object.fromEntries(
    PUBLIC_SURFACES.flatMap((s) =>
      s.primaryForGroup && s.openApiGroup
        ? [[s.docsHref, [s.openApiGroup]] as const]
        : []
    )
  )
}

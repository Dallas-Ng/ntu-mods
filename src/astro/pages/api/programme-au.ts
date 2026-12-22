import type { APIRoute } from "astro"

import { ON_DEMAND_CACHE_CONTROL } from "@/lib/edge-cache"
import {
  CATEGORY_SHORT_LABELS,
  type ProgrammeCategory
} from "@/lib/programme-au"
import { queryProgrammeAu } from "@/lib/programme-au-query"
import { rateLimit } from "@/lib/server/guard"
import { json, jsonError, PUBLIC_API_HEADERS } from "@/lib/server/json"
import { withApiMetric } from "@/lib/server/metrics"

export const prerender = false

// Programme AU requirements from NTU's official Programme AU Requirements PDF.
// The cohorts are bundled with the worker, so this reads no database and
// makes no upstream request. Public and read-only, with CORS open like the
// module API.

const MISS_CACHE = "public, max-age=300, s-maxage=3600"
const MAX_QUERY_LENGTH = 100
const MAX_LIMIT = 1000
const CATEGORIES = new Set(Object.keys(CATEGORY_SHORT_LABELS))
const TRUE_VALUES = new Set(["1", "true"])
const FALSE_VALUES = new Set(["0", "false", ""])

export const GET: APIRoute = ({ url, request }) =>
  withApiMetric("programme_au", "get_programme_au", request, () =>
    serve(url, request)
  )

async function serve(url: URL, request: Request) {
  const limited = await rateLimit("MODULE_API_LIMITER", request, { cors: true })
  if (limited) return limited

  const cohortParam = url.searchParams.get("cohort")?.trim() || undefined
  const query = (url.searchParams.get("q") ?? "").trim()
  if (query.length > MAX_QUERY_LENGTH) {
    return jsonError(`q must be at most ${MAX_QUERY_LENGTH} characters`, 400, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }

  const categoryParam = (url.searchParams.get("category") ?? "all")
    .trim()
    .toLowerCase()
  if (categoryParam !== "all" && !CATEGORIES.has(categoryParam)) {
    return jsonError(
      `category must be one of ${[...CATEGORIES].join(", ")} or all`,
      400,
      { ...PUBLIC_API_HEADERS, "Cache-Control": MISS_CACHE }
    )
  }

  const id = url.searchParams.get("id")?.trim() || undefined
  if (id && id.length > 200) {
    return jsonError("id must be at most 200 characters", 400, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }

  const rawNoPhysics = url.searchParams.get("noPhysics")
  const noPhysicsParam = rawNoPhysics?.trim().toLowerCase() ?? ""
  if (
    rawNoPhysics !== null &&
    !TRUE_VALUES.has(noPhysicsParam) &&
    !FALSE_VALUES.has(noPhysicsParam)
  ) {
    return jsonError("noPhysics must be 1, true, 0 or false", 400, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }
  const noPhysics = TRUE_VALUES.has(noPhysicsParam)

  const rawLimit = url.searchParams.get("limit")
  let limit: number | undefined
  if (rawLimit !== null && rawLimit.trim() !== "") {
    const parsed = Number(rawLimit)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
      return jsonError(`limit must be an integer from 1 to ${MAX_LIMIT}`, 400, {
        ...PUBLIC_API_HEADERS,
        "Cache-Control": MISS_CACHE
      })
    }
    limit = parsed
  }

  const includeYearsParam = url.searchParams
    .get("includeYears")
    ?.trim()
    .toLowerCase()
  const includeYears =
    includeYearsParam === "1" || includeYearsParam === "true" ? true : undefined

  const result = queryProgrammeAu({
    id,
    cohort: cohortParam,
    query,
    category: categoryParam as ProgrammeCategory | "all",
    noPhysics,
    limit,
    includeYears
  })

  if (result.unknownCohort) {
    return jsonError(`Unknown cohort ${cohortParam}`, 404, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }

  if (id) {
    const entry = result.programmes[0]
    if (!entry) {
      return jsonError(`No programme ${id} in cohort ${result.cohort}`, 404, {
        ...PUBLIC_API_HEADERS,
        "Cache-Control": MISS_CACHE
      })
    }
    return json({ ...entry, cohort: result.cohort }, 200, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": ON_DEMAND_CACHE_CONTROL
    })
  }

  return json(
    {
      cohort: result.cohort,
      availableCohorts: result.availableCohorts,
      updatedOn: result.updatedOn,
      sourceUrl: result.sourceUrl,
      count: result.total,
      shown: result.shown,
      programmes: result.programmes
    },
    200,
    { ...PUBLIC_API_HEADERS, "Cache-Control": ON_DEMAND_CACHE_CONTROL }
  )
}

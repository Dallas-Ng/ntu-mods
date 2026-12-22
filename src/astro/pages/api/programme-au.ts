import type { APIRoute } from "astro"

import { ON_DEMAND_CACHE_CONTROL } from "@/lib/edge-cache"
import {
  CATEGORY_SHORT_LABELS,
  type ProgrammeCategory
} from "@/lib/programme-au"
import { queryProgrammeAu } from "@/lib/programme-au-query"
import { rateLimit } from "@/lib/server/guard"
import { json } from "@/lib/server/json"
import { withApiMetric } from "@/lib/server/metrics"

export const prerender = false

// Programme AU requirements from NTU's official Programme AU Requirements PDF.
// The cohorts are bundled with the worker, so this reads no database and
// makes no upstream request. Public and read-only, with CORS open like the
// module API.

const headers = {
  "Access-Control-Allow-Origin": "*",
  "X-Robots-Tag": "noindex"
}

const MISS_CACHE = "public, max-age=300, s-maxage=3600"
const MAX_QUERY_LENGTH = 100
const CATEGORIES = new Set(Object.keys(CATEGORY_SHORT_LABELS))

export const GET: APIRoute = ({ url, request }) =>
  withApiMetric("module_api", "get_programme_au", request, () =>
    serve(url, request)
  )

async function serve(url: URL, request: Request) {
  const limited = await rateLimit("MODULE_API_LIMITER", request)
  if (limited) {
    limited.headers.set("Access-Control-Allow-Origin", "*")
    return limited
  }

  const cohortParam = url.searchParams.get("cohort")?.trim() || undefined
  const query = (url.searchParams.get("q") ?? "").trim()
  if (query.length > MAX_QUERY_LENGTH) {
    return json(
      { error: `q must be at most ${MAX_QUERY_LENGTH} characters` },
      400,
      { ...headers, "Cache-Control": MISS_CACHE }
    )
  }

  const categoryParam = (url.searchParams.get("category") ?? "all")
    .trim()
    .toLowerCase()
  if (categoryParam !== "all" && !CATEGORIES.has(categoryParam)) {
    return json(
      {
        error: `category must be one of ${[...CATEGORIES].join(", ")} or all`
      },
      400,
      { ...headers, "Cache-Control": MISS_CACHE }
    )
  }

  const id = url.searchParams.get("id")?.trim() || undefined
  if (id && id.length > 200) {
    return json({ error: "id must be at most 200 characters" }, 400, {
      ...headers,
      "Cache-Control": MISS_CACHE
    })
  }

  const noPhysicsParam = url.searchParams.get("noPhysics")?.trim().toLowerCase()
  const noPhysics = noPhysicsParam === "1" || noPhysicsParam === "true"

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
    includeYears
  })

  if (result.unknownCohort) {
    return json({ error: `Unknown cohort ${cohortParam}` }, 404, {
      ...headers,
      "Cache-Control": MISS_CACHE
    })
  }

  if (id) {
    const entry = result.programmes[0]
    if (!entry) {
      return json(
        { error: `No programme ${id} in cohort ${result.cohort}` },
        404,
        { ...headers, "Cache-Control": MISS_CACHE }
      )
    }
    return json({ ...entry, cohort: result.cohort }, 200, {
      ...headers,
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
      programmes: result.programmes
    },
    200,
    { ...headers, "Cache-Control": ON_DEMAND_CACHE_CONTROL }
  )
}

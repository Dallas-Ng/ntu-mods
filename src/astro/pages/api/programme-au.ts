import type { APIRoute } from "astro"

import { ON_DEMAND_CACHE_CONTROL } from "@/lib/edge-cache"
import {
  PROGRAMME_AU_API_DEFAULT_LIMIT,
  PROGRAMME_AU_API_MAX_LIMIT
} from "@/lib/mcp/limits"
import {
  programmeAuArgs,
  PROGRAMME_AU_PARAMS,
  type Args
} from "@/lib/mcp/validate"
import { queryProgrammeAu, UnknownCohortError } from "@/lib/programme-au-query"
import { rateLimit } from "@/lib/server/guard"
import {
  json,
  jsonError,
  PUBLIC_API_HEADERS,
  PUBLIC_MISS_HEADERS
} from "@/lib/server/json"
import { withApiMetric } from "@/lib/server/metrics"
import { isToolError, ToolError } from "@/lib/webmcp/core"

export const prerender = false

// Programme AU requirements from NTU's official Programme AU Requirements PDF.
// The cohorts are bundled with the worker, so this reads no database and
// makes no upstream request. Public and read-only, with CORS open like the
// module API. Parameters, checks and results are those of get_programme_au.

const OK_HEADERS = {
  ...PUBLIC_API_HEADERS,
  "Cache-Control": ON_DEMAND_CACHE_CONTROL
} as const
const LIMITS = {
  default: PROGRAMME_AU_API_DEFAULT_LIMIT,
  max: PROGRAMME_AU_API_MAX_LIMIT
}
const FLAGS = new Set(["noPhysics", "includeYears"])
const FLAG_VALUES = new Map([
  ["1", true],
  ["true", true],
  ["0", false],
  ["false", false]
])

/** Query text as tool arguments. An empty value counts as left out. */
function argsFromQuery(params: URLSearchParams): Args {
  const args: Args = {}
  for (const [name, raw] of params) {
    if (!(PROGRAMME_AU_PARAMS as readonly string[]).includes(name)) {
      throw new ToolError(
        `Unknown parameter ${name.slice(0, 64)}. Use ${PROGRAMME_AU_PARAMS.join(", ")}.`
      )
    }
    if (params.getAll(name).length > 1) {
      throw new ToolError(`Pass ${name} only once.`)
    }
    const value = raw.trim()
    if (!value) continue
    if (!FLAGS.has(name)) {
      args[name] = value
      continue
    }
    const flag = FLAG_VALUES.get(value.toLowerCase())
    if (flag === undefined) {
      throw new ToolError(`${name} must be 1, true, 0 or false.`)
    }
    args[name] = flag
  }
  return args
}

export const GET: APIRoute = ({ url, request }) =>
  withApiMetric("programme_au", "get_programme_au", request, () =>
    serve(url, request)
  )

async function serve(url: URL, request: Request) {
  const limited = await rateLimit(
    "MODULE_API_LIMITER",
    request,
    PUBLIC_API_HEADERS
  )
  if (limited) return limited

  try {
    const args = programmeAuArgs(argsFromQuery(url.searchParams), LIMITS)
    // An unknown id is a 404 here, so `found` and `note` are only for the tools.
    const { found, note, ...body } = queryProgrammeAu(args)
    if (found === false) {
      return jsonError(note ?? "Not found", 404, PUBLIC_MISS_HEADERS)
    }
    return json(body, 200, OK_HEADERS)
  } catch (error) {
    if (!isToolError(error)) throw error
    const status = error instanceof UnknownCohortError ? 404 : 400
    return jsonError(error.message, status, PUBLIC_MISS_HEADERS)
  }
}

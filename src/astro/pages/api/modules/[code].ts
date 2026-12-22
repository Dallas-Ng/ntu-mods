import type { APIRoute } from "astro"

import { ON_DEMAND_CACHE_CONTROL } from "@/lib/edge-cache"
import { toModuleJson } from "@/lib/module-json"
import { getLatestModuleSnapshot } from "@/lib/server/edge/get-module-snapshot"
import { getKnownCodes } from "@/lib/server/edge/known-codes"
import { rateLimit } from "@/lib/server/guard"
import { json, jsonError, PUBLIC_API_HEADERS } from "@/lib/server/json"
import { withApiMetric } from "@/lib/server/metrics"

export const prerender = false

// Same shape the data layer accepts; rejecting the rest here costs no D1 query.
const CODE = /^[A-Z0-9]{2,12}$/

// A miss is one cheap D1 query, but every distinct code is a cache miss, so
// unknown codes are cached too.
const MISS_CACHE = "public, max-age=300, s-maxage=3600"

/**
 * One module as JSON: the record behind /mods/CODE. Read by the WebMCP
 * get_module tool and listed in ai-catalog.json. Read-only, no personal data.
 *
 * Public and built on by third parties, and a cold request costs about a dozen
 * D1 queries, so it is hardened: one canonical URL per module (uppercase code,
 * no query string) so the edge cache key cannot be varied to force misses, a
 * format check before any query, cached 404s, a per-IP limit on what does reach
 * the worker, and a 503 rather than an uncaught error if D1 fails. Edge cache
 * hits never reach here, so metrics see misses only.
 */
export const GET: APIRoute = ({ params, url, request }) =>
  withApiMetric("module_api", "get_module", request, () =>
    serve(params.code ?? "", url, request)
  )

async function serve(raw: string, url: URL, request: Request) {
  const code = raw.toUpperCase()

  // Before the cheap branches too, so a flood of unique junk URLs (each one a
  // cache miss that still costs a worker run) is counted. Cached responses
  // never reach here.
  const limited = await rateLimit("MODULE_API_LIMITER", request, { cors: true })
  if (limited) return limited

  if (!CODE.test(code)) {
    return jsonError("Invalid module code", 400, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }

  if (url.search || raw !== code) {
    return new Response(null, {
      status: 308,
      headers: {
        Location: `/api/modules/${encodeURIComponent(code)}`,
        "Cache-Control": "public, max-age=86400",
        ...PUBLIC_API_HEADERS
      }
    })
  }

  // Made-up codes stop here without a D1 query, so D1 work is capped at one
  // lookup per real module (then cached), however fast someone guesses codes.
  const codes = await getKnownCodes(url.origin)
  if (codes && !codes.has(code)) {
    return jsonError(`No module ${code}`, 404, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }

  let snapshot
  try {
    snapshot = await getLatestModuleSnapshot(code)
  } catch (error) {
    console.error("[api/modules] snapshot failed", error)
    return jsonError("Temporarily unavailable", 503, {
      ...PUBLIC_API_HEADERS,
      "Retry-After": "30"
    })
  }

  if (!snapshot) {
    return jsonError(`No module ${code}`, 404, {
      ...PUBLIC_API_HEADERS,
      "Cache-Control": MISS_CACHE
    })
  }

  return json(toModuleJson(snapshot), 200, {
    ...PUBLIC_API_HEADERS,
    "Cache-Control": ON_DEMAND_CACHE_CONTROL
  })
}

import type { APIRoute } from "astro"
import { env, waitUntil } from "cloudflare:workers"

import { MODULE_CODE } from "@/lib/mcp/limits"
import { getKnownCodes } from "@/lib/server/edge/known-codes"
import { rateLimit } from "@/lib/server/guard"
import { json, jsonError, NOINDEX_HEADER } from "@/lib/server/json"
import { type MetricContext, withApiMetric } from "@/lib/server/metrics"
import { readVacancyHistory } from "@/lib/server/vacancy/history"
import { timeToFull } from "@/lib/vacancy/history"

export const prerender = false

// How long each index took to fill this registration round, from the sweep's
// history in D1. Visitors never cause a request to NTU: each module is one
// cached response, so a location reads D1 at most once every five minutes
// however many people are looking.

const MAX_AGE = 300

export const GET: APIRoute = ({ url, request }) =>
  withApiMetric("vacancy_history", "history", request, (metric) =>
    serve(url, request, metric)
  )

async function serve(url: URL, request: Request, metric: MetricContext) {
  // One canonical cache key per module, whatever the query string's case.
  const code = (url.searchParams.get("code") ?? "").trim().toUpperCase()
  if (!MODULE_CODE.test(code))
    return jsonError("Invalid module code", 400, NOINDEX_HEADER)

  const cacheKey = new Request(`${url.origin}/api/vacancy-history?code=${code}`)
  const hit = await caches.default.match(cacheKey)
  metric.detail = hit ? "hit" : "miss"
  if (hit) return hit

  // Hits skip this; only cache misses count. Any well-formed code misses once,
  // so a stream of made-up codes would otherwise be a D1 read each. Its own
  // generous limit because many students can share one campus IP, and because
  // it no longer shares the module route's tighter budget.
  const limited = await rateLimit("VACANCY_HISTORY_LIMITER", request)
  if (limited) return limited

  const codes = await getKnownCodes(url.origin)
  if (codes && !codes.has(code)) {
    const response = json({ semester: null, timeToFull: {} }, 200, {
      ...NOINDEX_HEADER,
      "Cache-Control": `public, max-age=${MAX_AGE}, s-maxage=${MAX_AGE}`
    })
    waitUntil(caches.default.put(cacheKey, response.clone()))
    return response
  }

  let history: Awaited<ReturnType<typeof readVacancyHistory>>
  try {
    history = await readVacancyHistory(env.DB, code)
  } catch (error) {
    console.error("[api/vacancy-history] read failed", error)
    return jsonError("Temporarily unavailable", 503, {
      ...NOINDEX_HEADER,
      "Retry-After": "30"
    })
  }
  const { semester, rows } = history
  const response = json({ semester, timeToFull: timeToFull(rows) }, 200, {
    ...NOINDEX_HEADER,
    "Cache-Control":
      semester === null
        ? "no-store"
        : `public, max-age=${MAX_AGE}, s-maxage=${MAX_AGE}`
  })
  if (semester !== null) {
    waitUntil(caches.default.put(cacheKey, response.clone()))
  }
  return response
}

import type { APIRoute } from "astro"
import { env, waitUntil } from "cloudflare:workers"

import { VACANCY_CACHE_CONTROL } from "@/lib/edge-cache"
import { json, jsonError, PUBLIC_API_HEADERS } from "@/lib/server/json"
import { type MetricContext, withApiMetric } from "@/lib/server/metrics"
import { readVacancyFeed } from "@/lib/server/vacancy/feed"

export const prerender = false

// Index vacancies for the current registration semester, as last read from
// NTU by the scheduled sweep (src/worker.ts). Visitors never cause a request to
// NTU: this only reads D1, and the whole feed is one cached response, so a
// location reads D1 at most once a minute however many people are looking.

export const GET: APIRoute = ({ url, request }) =>
  withApiMetric("vacancies", "feed", request, (metric) => serve(url, metric))

async function serve(url: URL, metric: MetricContext) {
  const cacheKey = new Request(`${url.origin}/api/vacancies`)
  const hit = await caches.default.match(cacheKey)
  metric.detail = hit ? "hit" : "miss"
  if (hit) return hit

  let feed: Awaited<ReturnType<typeof readVacancyFeed>>
  try {
    feed = await readVacancyFeed(env.DB, Date.now())
  } catch (error) {
    console.error("[api/vacancies] read failed", error)
    return jsonError("Temporarily unavailable", 503, {
      ...PUBLIC_API_HEADERS,
      "Retry-After": "30"
    })
  }
  const response = json(feed, 200, {
    ...PUBLIC_API_HEADERS,
    "Cache-Control": VACANCY_CACHE_CONTROL
  })
  if (feed.semester !== null) {
    waitUntil(caches.default.put(cacheKey, response.clone()))
  }
  return response
}

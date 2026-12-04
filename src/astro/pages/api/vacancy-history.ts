import type { APIRoute } from "astro"
import { env, waitUntil } from "cloudflare:workers"

import { rateLimit } from "@/lib/server/guard"
import { json } from "@/lib/server/json"
import { readVacancyHistory } from "@/lib/server/vacancy/history"
import { timeToFull } from "@/lib/vacancy/history"

export const prerender = false

// How long each index took to fill this registration round, from the sweep's
// history in D1. Visitors never cause a request to NTU: each module is one
// cached response, so a location reads D1 at most once every five minutes
// however many people are looking.

const MAX_AGE = 300
const CODE = /^[A-Z0-9]{2,12}$/

export const GET: APIRoute = async ({ url, request }) => {
  // One canonical cache key per module, whatever the query string's case.
  const code = (url.searchParams.get("code") ?? "").trim().toUpperCase()
  if (!CODE.test(code)) return json({ error: "Invalid module code" }, 400)

  const cacheKey = new Request(`${url.origin}/api/vacancy-history?code=${code}`)
  const hit = await caches.default.match(cacheKey)
  if (hit) return hit

  // Hits skip this. Any well-formed code misses the cache once, so a stream of
  // made-up codes would otherwise be a D1 read each.
  const limited = await rateLimit("MODULE_API_LIMITER", request)
  if (limited) return limited

  const { semester, rows } = await readVacancyHistory(env.DB, code)
  const response = json({ semester, timeToFull: timeToFull(rows) }, 200, {
    "Cache-Control": `public, max-age=${MAX_AGE}, s-maxage=${MAX_AGE}`
  })
  waitUntil(caches.default.put(cacheKey, response.clone()))
  return response
}

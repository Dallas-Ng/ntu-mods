import { env, waitUntil } from "cloudflare:workers"

import { ON_DEMAND_CACHE_CONTROL } from "@/lib/edge-cache"
import {
  getLatestModuleSnapshot,
  getModuleIndexes
} from "@/lib/server/edge/get-module-snapshot"
import { getKnownCodes } from "@/lib/server/edge/known-codes"
import { createMcpEndpoint } from "@/lib/server/mcp/endpoint"
import { createMcpHandlers } from "@/lib/server/mcp/handlers"
import { readVacancyFeed } from "@/lib/server/vacancy/feed"

// The vacancy feed is every course's newest reading (~1,150 D1 rows), so keep
// it per isolate for a minute, as /api/vacancies does at the edge. The sweep
// only changes a course every 10 minutes at most.
const FEED_TTL_MS = 60_000
// An empty feed may simply precede the semester's first sweep or data load;
// keep it only briefly so the next call can pick up a real feed.
const EMPTY_FEED_TTL_MS = 10_000

const createVacancyFeedReader = (origin: string) => {
  let feed: {
    at: number
    value: ReturnType<typeof readVacancyFeed>
    ttl: number
  } | null = null

  return () => {
    const now = Date.now()
    if (!feed || now - feed.at > feed.ttl) {
      const value = (async () => {
        const cacheKey = new Request(`${origin}/api/vacancies`)
        try {
          const hit = await caches.default.match(cacheKey)
          if (hit) {
            return (await hit.json()) as Awaited<
              ReturnType<typeof readVacancyFeed>
            >
          }
        } catch (error) {
          console.error("[mcp] vacancy feed cache read failed", error)
        }

        const resolved = await readVacancyFeed(env.DB, now)
        if (resolved.semester !== null) {
          waitUntil(
            caches.default
              .put(
                cacheKey,
                new Response(JSON.stringify(resolved), {
                  headers: {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": "public, max-age=60, s-maxage=60"
                  }
                })
              )
              .catch((error) => {
                console.error("[mcp] vacancy feed cache write failed", error)
              })
          )
        }
        return resolved
      })()
      const entry = { at: now, value, ttl: FEED_TTL_MS }
      value.then(
        (resolved) => {
          if (resolved.semester === null) entry.ttl = EMPTY_FEED_TTL_MS
        },
        () => {
          // A failed read is not kept, so the next call tries again. Only clear
          // the cache if another call has not already replaced this entry.
          if (feed === entry) feed = null
        }
      )
      feed = entry
    }
    return feed.value
  }
}

// Built lazily per origin so non-MCP traffic pays nothing on cold start,
// interleaved hosts cannot cross-contaminate ASSETS/cache keys, and memoised
// data files survive between MCP calls.
const endpoints = new Map<string, ReturnType<typeof createMcpEndpoint>>()
const MAX_ENDPOINTS = 8
const getEndpoint = (origin: string) => {
  let hit = endpoints.get(origin)
  if (!hit) {
    if (endpoints.size >= MAX_ENDPOINTS) {
      const oldest = endpoints.keys().next().value
      if (oldest !== undefined) endpoints.delete(oldest)
    }
    hit = createMcpEndpoint(
      createMcpHandlers({
        async loadAsset(path) {
          const res = await env.ASSETS.fetch(`${origin}${path}`)
          if (res.status === 404) return null
          if (!res.ok) throw new Error(`${path} ${res.status}`)
          return res.json()
        },
        getKnownCodes: () => getKnownCodes(origin),
        getLatestModuleSnapshot,
        getModuleIndexes,
        getVacancyFeed: createVacancyFeedReader(origin),
        cache: {
          async get(key) {
            try {
              const hit = await caches.default.match(key)
              return hit ? await hit.json() : undefined
            } catch (error) {
              console.error("[mcp] cache read failed", error)
              return undefined
            }
          },
          async put(key, value, cacheControl = ON_DEMAND_CACHE_CONTROL) {
            waitUntil(
              caches.default
                .put(
                  key,
                  new Response(JSON.stringify(value), {
                    headers: { "Cache-Control": cacheControl }
                  })
                )
                .catch((error) => {
                  console.error("[mcp] cache write failed", error)
                })
            )
          }
        }
      })
    )
    endpoints.set(origin, hit)
  }
  return hit
}

export function handleMcpRequest(
  request: Request,
  requestOrigin: string
): Promise<Response> {
  return getEndpoint(requestOrigin)(request, requestOrigin)
}

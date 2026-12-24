import { ON_DEMAND_CACHE_CONTROL } from "@/lib/edge-cache"
import { MODULE_CODE } from "@/lib/mcp/limits"
import { moduleCard } from "@/lib/og/cards"
import type { ModuleCardData } from "@/lib/og/image-url"
import { drawCard } from "@/lib/server/edge/draw-card"
import { getKnownCodes } from "@/lib/server/edge/known-codes"
import { rateLimit } from "@/lib/server/guard"
import { jsonError, PUBLIC_MISS_HEADERS } from "@/lib/server/json"

const VERSION = /^\?v=[a-z0-9]{1,7}$/

/**
 * A module's social card, drawn from D1 on the first request and then kept at
 * the edge. There are over 30,000 with the single semesters, so the build does
 * not write them. `v` only makes a changed card a new URL (image-url.ts); any
 * other query string is dropped so it cannot force a fresh drawing each time.
 */
export async function moduleCardResponse(
  request: Request,
  url: URL,
  code: string,
  load: () => Promise<ModuleCardData | null>
) {
  const limited = await rateLimit("CARD_LIMITER", request)
  if (limited) return limited

  if (!MODULE_CODE.test(code)) {
    return jsonError("Invalid module code", 400, PUBLIC_MISS_HEADERS)
  }
  if (url.search && !VERSION.test(url.search)) {
    return new Response(null, {
      status: 308,
      headers: {
        Location: url.pathname,
        "Cache-Control": "public, max-age=86400"
      }
    })
  }
  const codes = await getKnownCodes(url.origin)
  if (codes && !codes.has(code)) {
    return jsonError(`No module ${code}`, 404, PUBLIC_MISS_HEADERS)
  }

  try {
    const data = await load()
    if (!data) return jsonError("No such card", 404, PUBLIC_MISS_HEADERS)
    return await drawCard(url.origin, ON_DEMAND_CACHE_CONTROL, (logo) =>
      moduleCard({ ...data, logo })
    )
  } catch (error) {
    console.error("[og/mods] card failed", error)
    return jsonError("Temporarily unavailable", 503, { "Retry-After": "30" })
  }
}

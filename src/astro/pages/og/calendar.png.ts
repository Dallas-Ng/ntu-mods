import type { APIRoute } from "astro"

import { getAllAcademicYearCalendars } from "@/lib/academic-calendar"
import { calendarCardData } from "@/lib/og/calendar"
import { calendarCard } from "@/lib/og/cards"
import { drawCard } from "@/lib/server/edge/draw-card"
import { rateLimit } from "@/lib/server/guard"
import { jsonError } from "@/lib/server/json"
import {
  secondsToSingaporeMidnight,
  singaporeToday
} from "@/lib/singapore-time"

export const prerender = false

/**
 * The /calendar social card, with today marked. Drawn on request because the
 * page is only built on a deploy; the copy is kept until the day ends.
 */
export const GET: APIRoute = async ({ url, request }) => {
  const limited = await rateLimit("CARD_LIMITER", request)
  if (limited) return limited
  if (url.search) {
    return new Response(null, {
      status: 308,
      headers: {
        Location: url.pathname,
        "Cache-Control": "public, max-age=86400"
      }
    })
  }
  const now = new Date()
  const left = secondsToSingaporeMidnight(now)
  try {
    return await drawCard(
      url.origin,
      `public, max-age=${Math.min(left, 3600)}, s-maxage=${left}`,
      (logo) =>
        calendarCard({
          ...calendarCardData(
            getAllAcademicYearCalendars(),
            singaporeToday(now)
          ),
          logo
        })
    )
  } catch (error) {
    console.error("[og/calendar] card failed", error)
    return jsonError("Temporarily unavailable", 503, { "Retry-After": "30" })
  }
}

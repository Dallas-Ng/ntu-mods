import type { APIRoute } from "astro"

import { offeringCardData } from "@/lib/og/image-url"
import { getModuleSnapshot } from "@/lib/server/edge/get-module-snapshot"
import { moduleCardResponse } from "@/lib/server/edge/module-card"

export const prerender = false

/** The card of one module in one semester. */
export const GET: APIRoute = ({ params, url, request }) => {
  const { code = "", year = "", semester = "" } = params
  return moduleCardResponse(request, url, code, async () => {
    const snapshot = await getModuleSnapshot(code, year, semester)
    return snapshot && offeringCardData({ ...snapshot, year, semester })
  })
}

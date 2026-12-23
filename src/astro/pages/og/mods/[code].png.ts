import type { APIRoute } from "astro"

import { moduleCardData } from "@/lib/og/image-url"
import { getLatestModuleSnapshot } from "@/lib/server/edge/get-module-snapshot"
import { moduleCardResponse } from "@/lib/server/edge/module-card"

export const prerender = false

/** A module's card, from its newest offering. */
export const GET: APIRoute = ({ params, url, request }) => {
  const code = params.code ?? ""
  return moduleCardResponse(request, url, code, async () => {
    const snapshot = await getLatestModuleSnapshot(code)
    return snapshot && moduleCardData(snapshot)
  })
}

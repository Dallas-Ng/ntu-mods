import type { APIRoute } from "astro"

import {
  ADMIN_NO_STORE,
  adminConfigured,
  clearSessionCookie
} from "@/lib/server/admin/auth"
import { isCrossSite } from "@/lib/server/guard"

export const prerender = false

export const POST: APIRoute = async ({ request }) => {
  if (!adminConfigured()) {
    return new Response(null, { status: 404, headers: ADMIN_NO_STORE })
  }
  if (isCrossSite(request)) {
    return new Response(null, { status: 403, headers: ADMIN_NO_STORE })
  }
  return new Response(null, {
    status: 303,
    headers: {
      ...ADMIN_NO_STORE,
      Location: "/command-center",
      "Set-Cookie": clearSessionCookie(new URL(request.url))
    }
  })
}

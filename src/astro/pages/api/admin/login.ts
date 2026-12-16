import type { APIRoute } from "astro"

import {
  ADMIN_NO_STORE,
  adminConfigured,
  checkPassword,
  sessionCookie
} from "@/lib/server/admin/auth"
import { bodyTooLarge, isCrossSite, rateLimit } from "@/lib/server/guard"

export const prerender = false

const MAX_BODY_BYTES = 4096

const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, {
    status: 303,
    headers: { ...ADMIN_NO_STORE, Location: location, ...headers }
  })

const status = (code: number) =>
  new Response(null, { status: code, headers: ADMIN_NO_STORE })

export const POST: APIRoute = async ({ request }) => {
  if (!adminConfigured()) return status(404)
  if (isCrossSite(request)) return status(403)
  if (bodyTooLarge(request, MAX_BODY_BYTES)) return status(413)

  const limited = await rateLimit("ADMIN_LOGIN_LIMITER", request)
  if (limited) {
    for (const [name, value] of Object.entries(ADMIN_NO_STORE)) {
      limited.headers.set(name, value)
    }
    return limited
  }

  let password: unknown
  try {
    const form = await request.formData()
    password = form.get("password")
  } catch {
    password = null
  }

  if (typeof password === "string" && (await checkPassword(password))) {
    return redirect("/command-center", {
      "Set-Cookie": await sessionCookie(new URL(request.url))
    })
  }
  return redirect("/command-center?error=1")
}

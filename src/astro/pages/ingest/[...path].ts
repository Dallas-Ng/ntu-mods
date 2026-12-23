import type { APIRoute } from "astro"

import { bodyTooLarge, isCrossSite, readBodyLimited } from "@/lib/server/guard"

// PostHog reverse-proxy — replaces the Vercel-only rewrite rules previously
// in vercel.json. Cloudflare Pages' declarative _redirects can only "proxy"
// (200 status) to relative paths, not external domains, so this runs as a
// real Worker request instead. Runs at request time via fetch() only — no
// fs, so it's safe under Cloudflare's workerd runtime.
export const prerender = false

const ASSETS_ORIGIN = "https://us-assets.i.posthog.com"
const INGEST_ORIGIN = "https://us.i.posthog.com"

const isCacheableAsset = (pathname: string) =>
  pathname.startsWith("/static/") || pathname.startsWith("/array/")

function resolveTarget(path: string, search: string): URL | null {
  if (!path || path.startsWith("/") || path.includes("\\")) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(path)
  } catch {
    return null
  }
  if (decoded.startsWith("/") || decoded.includes("\\")) return null
  const hasTraversal = [path, decoded].some((candidate) =>
    candidate.split("/").some((segment) => segment === "..")
  )
  if (hasTraversal) return null

  const origin =
    path.startsWith("static/") || path.startsWith("array/")
      ? ASSETS_ORIGIN
      : INGEST_ORIGIN
  let target: URL
  try {
    target = new URL(path, `${origin}/`)
  } catch {
    return null
  }
  target.search = search
  return target.origin === origin ? target : null
}

// Headers that describe *this* origin rather than the upstream request, and
// must not be forwarded verbatim to PostHog. Any cf-* header is stripped too.
const STRIPPED_REQUEST_HEADERS = [
  "host",
  "cookie",
  "authorization",
  "x-forwarded-for",
  "x-real-ip"
]
// Upstream must not be able to set cookies or credentials on the ntumods.com
// origin through the proxy.
const STRIPPED_RESPONSE_HEADERS = [
  "set-cookie",
  "access-control-allow-credentials"
]

// PostHog batches (and session recordings) are the only legitimate bodies.
const MAX_BODY_BYTES = 5_000_000

const handler: APIRoute = async ({ params, request, url }) => {
  if (isCrossSite(request, url.origin)) {
    return new Response("Forbidden", { status: 403 })
  }
  // Every Chromium browser (Chrome, Edge, Android WebView) has sent
  // Sec-Fetch-Site over HTTPS since v76; bots spoofing its User-Agent omit it.
  // Old Safari never sent it, so scope to Chromium only.
  if (
    request.method === "POST" &&
    request.headers.get("user-agent")?.includes("Chrome/") &&
    !request.headers.has("sec-fetch-site")
  ) {
    return new Response("Forbidden", { status: 403 })
  }
  if (bodyTooLarge(request, MAX_BODY_BYTES)) {
    return new Response("Request too large", { status: 413 })
  }
  const path = params.path ?? ""
  const target = resolveTarget(path, url.search)
  if (!target) return new Response("Invalid path", { status: 400 })

  const headers = new Headers(request.headers)
  for (const name of Array.from(headers.keys())) {
    if (name.startsWith("cf-")) headers.delete(name)
  }
  for (const name of STRIPPED_REQUEST_HEADERS) headers.delete(name)
  // Forward only Cloudflare's verified client IP for PostHog GeoIP so visitors
  // cannot spoof X-Forwarded-For while geography breakdowns stay accurate.
  const clientIp = request.headers.get("cf-connecting-ip")
  if (clientIp) headers.set("X-Forwarded-For", clientIp)

  const hasBody = request.method !== "GET" && request.method !== "HEAD"
  let body: Uint8Array | undefined
  if (hasBody) {
    headers.delete("content-length")
    headers.delete("transfer-encoding")
    let bytes: Uint8Array | null
    try {
      bytes = await readBodyLimited(request, MAX_BODY_BYTES)
    } catch {
      // The visitor left mid-upload; nobody is waiting for this answer.
      return new Response("Incomplete request", {
        status: 400,
        headers: { "Cache-Control": "no-store" }
      })
    }
    if (bytes === null) {
      return new Response("Request too large", { status: 413 })
    }
    body = bytes
  }

  let proxied: Response
  try {
    proxied = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000)
    })
  } catch (error) {
    // Keep 5xx so posthog-js retries; no proxy-side retry here.
    const timedOut = error instanceof Error && error.name === "TimeoutError"
    return new Response(timedOut ? "Gateway Timeout" : "Bad Gateway", {
      status: timedOut ? 504 : 502,
      headers: { "Cache-Control": "no-store" }
    })
  }

  const responseHeaders = new Headers(proxied.headers)
  for (const name of STRIPPED_RESPONSE_HEADERS) responseHeaders.delete(name)
  const location = responseHeaders.get("location")
  if (location && proxied.status >= 300 && proxied.status < 400) {
    try {
      const resolved = new URL(location, target)
      if (
        resolved.origin === ASSETS_ORIGIN ||
        resolved.origin === INGEST_ORIGIN
      ) {
        responseHeaders.set(
          "location",
          `/ingest${resolved.pathname}${resolved.search}`
        )
      } else {
        responseHeaders.delete("location")
      }
    } catch {
      responseHeaders.delete("location")
    }
  }
  // The SDK bundle and its config are the same for every visitor; let the edge
  // answer them instead of running the Worker and PostHog's origin each time.
  if (
    request.method === "GET" &&
    proxied.ok &&
    isCacheableAsset(target.pathname)
  ) {
    responseHeaders.set(
      "Cache-Control",
      "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400"
    )
  }

  return new Response(proxied.body, {
    status: proxied.status,
    headers: responseHeaders
  })
}

export const GET = handler
export const POST = handler
export const HEAD = handler
export const OPTIONS = handler

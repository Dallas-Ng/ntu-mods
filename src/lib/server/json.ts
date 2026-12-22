export const NOINDEX_HEADER = { "X-Robots-Tag": "noindex" } as const

/** Headers shared by public, read-only JSON API routes. */
export const PUBLIC_API_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "Retry-After",
  ...NOINDEX_HEADER
} as const

/** Cache-Control for cached 400/404 misses on public lookup routes. */
export const MISS_CACHE_CONTROL = "public, max-age=300, s-maxage=3600"

export const PUBLIC_MISS_HEADERS = {
  ...PUBLIC_API_HEADERS,
  "Cache-Control": MISS_CACHE_CONTROL
} as const

/** A JSON response; extra headers may add to or override Content-Type. */
export const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      ...headers
    }
  })

/** A JSON error response (`{ error }`), defaulting to `Cache-Control: no-store`. */
export const jsonError = (
  error: string,
  status: number,
  headers?: HeadersInit
) =>
  json({ error }, status, {
    "Cache-Control": "no-store",
    ...headers
  })

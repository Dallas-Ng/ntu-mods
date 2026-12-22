/** Headers shared by public, read-only JSON API routes. */
export const PUBLIC_API_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "X-Robots-Tag": "noindex"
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

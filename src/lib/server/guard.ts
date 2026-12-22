import { env } from "cloudflare:workers"

type LimiterName =
  | "MODULE_API_LIMITER"
  | "FEEDBACK_LIMITER"
  | "VIEWS_LIMITER"
  | "WALK_LIMITER"
  | "MCP_LIMITER"
  | "VACANCY_HISTORY_LIMITER"
  | "ADMIN_LOGIN_LIMITER"

/**
 * 429 when this IP is over the named Workers Rate Limiting binding, else null.
 * A missing binding (local dev) never limits. ponytail: limits are per
 * Cloudflare location; add a WAF rule for a global cap.
 */
export async function rateLimit(
  name: LimiterName,
  request: Request,
  options?: { cors?: boolean }
): Promise<Response | null> {
  const limiter = env[name]
  if (!limiter) return null
  const key = request.headers.get("cf-connecting-ip") ?? "unknown"
  const { success } = await limiter.limit({ key })
  if (success) return null
  return new Response(
    JSON.stringify({ error: "Rate limit exceeded. Retry in a minute." }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Retry-After": "60",
        "Cache-Control": "no-store",
        ...(options?.cors ? { "Access-Control-Allow-Origin": "*" } : {})
      }
    }
  )
}

/**
 * Browsers always send Origin on cross-site POSTs. Reject one that is not this
 * site; requests without Origin (curl, server code) pass and are left to the
 * rate limit.
 */
export function isCrossSite(request: Request, requestOrigin?: string): boolean {
  const origin = request.headers.get("origin")
  return !!origin && origin !== (requestOrigin ?? new URL(request.url).origin)
}

/** True when the declared body is larger than `max` bytes. */
export const bodyTooLarge = (request: Request, max: number): boolean =>
  Number(request.headers.get("content-length") ?? 0) > max

/**
 * True when the Content-Type media type is exactly `application/json` (ignoring
 * parameters like `; charset=utf-8`), so `text/plain; x=application/json`
 * cannot slip past.
 */
export function isJsonContentType(request: Request): boolean {
  const ct = request.headers.get("content-type")
  return (
    ct !== null &&
    ct.split(";", 1)[0].trim().toLowerCase() === "application/json"
  )
}

/**
 * The request body bytes, or null as soon as the cumulative bytes read exceed
 * `max` (declared or streamed, so a missing or chunked Content-Length cannot
 * bypass the cap). Reads chunk by chunk so an over-limit body is never fully
 * buffered; an absent body is empty.
 */
export async function readBodyLimited(
  request: Request,
  max: number
): Promise<Uint8Array | null> {
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array(0)
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      void reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/** The request body decoded as UTF-8 text, or null once it passes `max` bytes. */
export async function readTextLimited(
  request: Request,
  max: number
): Promise<string | null> {
  const bytes = await readBodyLimited(request, max)
  return bytes === null ? null : new TextDecoder().decode(bytes)
}

import {
  CLIENT_INFO_META_KEY,
  createMcpHandler
} from "@modelcontextprotocol/server"
import { env, waitUntil } from "cloudflare:workers"

import { MAX_BODY_BYTES, MCP_DISABLED_RETRY_AFTER } from "@/lib/mcp/limits"
import { reportServerError } from "@/lib/posthog-server"
import {
  bodyTooLarge,
  isCrossSite,
  isJsonContentType,
  rateLimit,
  readTextLimited
} from "@/lib/server/guard"
import {
  httpOutcome,
  metricsSink,
  recordApiMetric,
  uaProduct
} from "@/lib/server/metrics"

import { clientProperties, createMcpCapture, newSessionId } from "./analytics"
import type { McpHandlers } from "./handlers"
import { createMcpServer } from "./server"

export { MAX_BODY_BYTES }

const reply = (status: number, error: string, extra: HeadersInit = {}) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra
    }
  })

// The SDK warns on every createMcpHandler call with responseMode "json" that
// mid-call notifications are dropped. No tool here sends any (each returns
// one result), so the warning is only noise: once per origin per isolate in
// Worker logs, and once per test. Construction is synchronous, so only that
// one line is filtered, and only while the handler is built.
const JSON_MODE_WARNING = "responseMode: 'json' drops mid-call notifications"

function withoutJsonModeWarning<T>(build: () => T): T {
  const warn = console.warn
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].startsWith(JSON_MODE_WARNING))
      return
    warn(...args)
  }
  try {
    return build()
  } finally {
    console.warn = warn
  }
}

// JSON-RPC methods recorded by name in the "mcp_http" metric; anything else is
// "other", so a caller cannot fill the dataset with made-up method names.
const KNOWN_METHODS = new Set([
  "initialize",
  "notifications/initialized",
  "notifications/cancelled",
  "ping",
  "tools/list",
  "tools/call",
  "resources/list",
  "prompts/list"
])

const methodLabel = (method: unknown) =>
  typeof method !== "string" || method === ""
    ? ""
    : KNOWN_METHODS.has(method)
      ? method
      : "other"

/** What serve() learnt from the parsed body; read only if metrics are on. */
type Seen = { method?: unknown; params?: unknown }

/** What the request says about its client: clientInfo name, else User-Agent. */
function clientLabel(params: unknown, headers: Headers): string {
  const p = (params ?? {}) as Record<string, unknown>
  const meta = (p._meta ?? {}) as Record<string, unknown>
  // _meta first, as createMcpServer reads it, so both points agree.
  const info = (meta[CLIENT_INFO_META_KEY] ?? p.clientInfo) as
    { name?: unknown } | undefined
  return typeof info?.name === "string" ? info.name : uaProduct(headers)
}

/**
 * POST /mcp. Checks run cheapest first and each rejects before any later work,
 * so a caller without a valid-looking request costs the worker almost nothing.
 * There is no sign-in: the only limiter is a high per-IP flood ceiling, and
 * every tool is cheap by construction (see docs/mcp.md).
 */
export function createMcpEndpoint(handlers: McpHandlers) {
  const capture = createMcpCapture(env.PUBLIC_POSTHOG_TOKEN, waitUntil)
  const reportError = (error: unknown, properties: Record<string, unknown>) =>
    reportServerError(
      env.PUBLIC_POSTHOG_TOKEN,
      waitUntil,
      "mcp",
      error,
      properties
    )
  const mcp = withoutJsonModeWarning(() =>
    createMcpHandler(
      () => createMcpServer(handlers, capture, reportError, metricsSink()),
      {
        legacy: "stateless",
        responseMode: "json",
        onerror: (error) => console.error("[mcp] protocol error", error.message)
      }
    )
  )

  // One "mcp_http" point per request, rejected ones included, next to the
  // per-tool "mcp" points that createMcpServer writes.
  return async function handle(
    request: Request,
    origin?: string
  ): Promise<Response> {
    const sink = metricsSink()
    const seen: Seen = {}
    if (!sink) return serve(request, origin, seen)
    const started = performance.now()
    let status = 500
    try {
      const response = await serve(request, origin, seen)
      status = response.status
      return response
    } finally {
      try {
        const parsed = "method" in seen
        recordApiMetric(sink, {
          surface: "mcp_http",
          // The Mcp-Method header only stands in when no body was parsed.
          route: methodLabel(
            parsed ? seen.method : request.headers.get("mcp-method")
          ),
          outcome: httpOutcome(status),
          status,
          client: parsed
            ? clientLabel(seen.params, request.headers)
            : uaProduct(request.headers),
          durationMs: performance.now() - started
        })
      } catch {
        // Never let a metric replace the response or the error.
      }
    }
  }

  async function serve(
    request: Request,
    origin: string | undefined,
    seen: Seen
  ): Promise<Response> {
    // Kill switch: a Worker secret, so it survives deploys and flips in
    // seconds from the dashboard, with no build and no paid plan.
    if (env.MCP_DISABLED) {
      return reply(503, "The MCP server is switched off.", {
        "Retry-After": String(MCP_DISABLED_RETRY_AFTER)
      })
    }
    // GET and DELETE are SSE and session calls; this server offers neither.
    if (request.method !== "POST") {
      return reply(405, "Method not allowed.", { Allow: "POST" })
    }
    if (!isJsonContentType(request)) {
      return reply(415, "Send application/json.")
    }
    if (bodyTooLarge(request, MAX_BODY_BYTES)) {
      return reply(413, "Request body too large.")
    }
    // Required by the MCP spec against DNS rebinding. Vendor servers and CLI
    // clients send no Origin, so they pass.
    if (isCrossSite(request, origin))
      return reply(403, "Cross-site requests are not allowed.")

    const limited = await rateLimit("MCP_LIMITER", request)
    if (limited) return limited

    const raw = await readTextLimited(request, MAX_BODY_BYTES)
    if (raw === null) return reply(413, "Request body too large.")
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      return reply(400, "Body is not valid JSON.")
    }
    // One request is at most one tool call, so the limiter counts real work.
    if (Array.isArray(body) || typeof body !== "object" || body === null) {
      return reply(400, "Send a single JSON-RPC message.")
    }

    const message = body as { method?: unknown; params?: unknown }
    seen.method = message.method
    seen.params = message.params

    const timestamp = new Date()
    const response = await mcp.fetch(request, { parsedBody: body })
    // The 2025 handshake. Each request is its own session (see analytics.ts),
    // so this mainly counts clients and protocol versions.
    if (capture && message.method === "initialize" && response.ok) {
      const params = (message.params ?? {}) as Record<string, unknown>
      capture("$mcp_initialize", newSessionId(), timestamp, {
        ...clientProperties({
          clientInfo: params.clientInfo,
          protocolVersion: params.protocolVersion,
          capabilities: params.capabilities,
          headers: request.headers
        })
      })
    }
    const headers = new Headers(response.headers)
    headers.set("Cache-Control", "no-store")
    headers.set("X-Content-Type-Options", "nosniff")
    headers.delete("Access-Control-Allow-Origin")
    return new Response(response.body, { status: response.status, headers })
  }
}

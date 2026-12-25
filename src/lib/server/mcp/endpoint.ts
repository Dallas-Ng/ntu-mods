import {
  CLIENT_INFO_META_KEY,
  createMcpHandler,
  MissingRequiredClientCapabilityError,
  UnsupportedProtocolVersionError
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
import { jsonError } from "@/lib/server/json"
import {
  metricsSink,
  withApiMetric,
  type MetricContext
} from "@/lib/server/metrics"

import { clientProperties, createMcpCapture, newSessionId } from "./analytics"
import type { McpHandlers } from "./handlers"
import { createMcpServer } from "./server"

export { MAX_BODY_BYTES }

const reply = (status: number, error: string, extra?: HeadersInit) =>
  jsonError(error, status, extra)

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

// The SDK reports rejected caller requests through onerror as well as our own
// faults. Keep the rejections at warn so real faults remain errors.
const isCallerRejection = (error: Error) =>
  error instanceof UnsupportedProtocolVersionError ||
  error instanceof MissingRequiredClientCapabilityError ||
  error.message.startsWith("Rejected inbound request")

// Anything else is "other", so callers cannot invent method labels.
const KNOWN_METHODS = new Set([
  "initialize",
  "notifications/initialized",
  "ping",
  "tools/list",
  "tools/call"
])

const methodLabel = (method: unknown) =>
  typeof method !== "string" || method === ""
    ? ""
    : KNOWN_METHODS.has(method)
      ? method
      : "other"

function clientName(params: unknown): string | undefined {
  const p = (params ?? {}) as Record<string, unknown>
  const meta = (p._meta ?? {}) as Record<string, unknown>
  // _meta first, as createMcpServer reads it, so both points agree.
  const info = (meta[CLIENT_INFO_META_KEY] ?? p.clientInfo) as
    { name?: unknown } | undefined
  return typeof info?.name === "string" ? info.name : undefined
}

/**
 * POST /mcp. Checks run cheapest first and each rejects before any later work,
 * so a caller without a valid-looking request costs the worker almost nothing.
 * There is no sign-in: the only limiter is a high per-IP flood ceiling, and
 * every tool is cheap by construction.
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
        onerror: (error) =>
          (isCallerRejection(error) ? console.warn : console.error)(
            "[mcp] protocol error",
            error.message
          )
      }
    )
  )

  // One "mcp_http" point per request, rejections included; createMcpServer
  // adds one "mcp" point per tool call. The Mcp-Method header labels requests
  // rejected before the body is parsed.
  return (request: Request, origin?: string) =>
    withApiMetric(
      "mcp_http",
      methodLabel(request.headers.get("mcp-method")),
      request,
      (metric) => serve(request, origin, metric)
    )

  async function serve(
    request: Request,
    origin: string | undefined,
    metric: MetricContext
  ): Promise<Response> {
    // Someone opened the address in a browser, or a search engine followed a
    // link to it: send them to the docs instead of an error. MCP clients never
    // ask for HTML.
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      request.headers.get("accept")?.includes("text/html")
    ) {
      return new Response(null, {
        status: 302,
        headers: {
          Location: "/developers/mcp",
          Vary: "Accept",
          "Cache-Control": "no-store"
        }
      })
    }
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
    metric.route = methodLabel(message.method)
    metric.client = clientName(message.params)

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

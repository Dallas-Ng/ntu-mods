import { env } from "cloudflare:workers"

// Long-term usage counts for the public API and /mcp, written to the Workers
// Analytics Engine dataset `ntu_mods_api_metrics` (binding `API_METRICS`).
// Queries and the full schema: docs/metrics.md.
//
// One data point per measured request or tool call:
//
//   index1   surface   "mcp" | "mcp_http" | "module_api" | "vacancies" | "vacancy_history"
//   blob1    surface   same as index1, so it can be grouped and filtered on
//   blob2    route     tool name for "mcp", JSON-RPC method for "mcp_http"
//                      ("" if rejected before the body was parsed),
//                      else a fixed name ("get_module", "feed", "history")
//   blob3    outcome   HTTP status as a string, or "ok" | "tool_error" | "error"
//                      for MCP tool calls
//   blob4    client    MCP client name, else the User-Agent product token
//   blob5    detail    "hit" | "miss" where the worker checks its own cache, else ""
//   double1  duration  milliseconds of wall time; Workers clocks only move on
//                      I/O, so CPU-only work reads as 0
//   double2  count     always 1, so SUM(_sample_interval * double2) counts requests
//
// Privacy, as with logCall() in mcp/server.ts: never IPs, cookies, arguments,
// search text, request bodies or raw path segments such as module codes. Every
// blob is a bounded value or a client label cut to 40 characters.
//
// writeDataPoint() is fire-and-forget (no await, no I/O on the response path).
// metricsSink() turns writes off without a binding, with API_METRICS_DISABLED,
// or for a minute after writeDataPoint throws.

export type MetricSurface =
  "mcp" | "mcp_http" | "module_api" | "vacancies" | "vacancy_history"

export interface ApiMetricPoint {
  surface: MetricSurface
  route: string
  outcome: string
  client?: string | null
  detail?: string
  durationMs: number
}

/** Longest stored blob. Keeps points compact and labels from carrying payloads. */
export const MAX_BLOB_LENGTH = 40

// Caller-supplied text (User-Agent, clientInfo.name) can be kilobytes, so it is
// cut to a small window before any regex runs: constant work per request.
const SCAN_WINDOW = MAX_BLOB_LENGTH * 4
const NON_PRINTABLE = /[^\x20-\x7E]/g

// Printable ASCII only: no control characters, no split surrogate pairs.
const clip = (value: string | null | undefined): string => {
  if (typeof value !== "string" || value === "") return ""
  const head = value.length > SCAN_WINDOW ? value.slice(0, SCAN_WINDOW) : value
  return head.replace(NON_PRINTABLE, "").slice(0, MAX_BLOB_LENGTH)
}

// If writeDataPoint ever throws (bad binding, runtime limit), stop calling it
// for a while instead of paying for an exception on every request.
const BREAKER_MS = 60_000
let pausedUntil = 0

/** Test hook: closes the breaker. */
export const resetMetricsBreaker = () => {
  pausedUntil = 0
}

/**
 * The dataset to write to, or undefined when metrics are off: no binding (dev,
 * previews, tests), the `API_METRICS_DISABLED` kill switch, or the breaker.
 */
export function metricsSink(): AnalyticsEngineDataset | undefined {
  const dataset = env.API_METRICS
  if (!dataset || env.API_METRICS_DISABLED) return undefined
  if (pausedUntil !== 0 && Date.now() < pausedUntil) return undefined
  return dataset
}

/**
 * Writes one point. Synchronous and never throws: writeDataPoint only queues
 * the point, and the runtime sends it after the response, so there is nothing
 * to await or retry.
 */
export function recordApiMetric(
  dataset: AnalyticsEngineDataset | undefined,
  point: ApiMetricPoint
): void {
  if (!dataset) return
  try {
    const ms = point.durationMs > 0 ? Math.round(point.durationMs) : 0
    dataset.writeDataPoint({
      indexes: [point.surface],
      blobs: [
        point.surface,
        clip(point.route),
        clip(point.outcome),
        clip(point.client),
        clip(point.detail)
      ],
      doubles: [Number.isFinite(ms) ? ms : 0, 1]
    })
  } catch {
    pausedUntil = Date.now() + BREAKER_MS
  }
}

/** The User-Agent's first product token ("curl/8.5" gives "curl"), clipped. */
export function uaProduct(headers: Headers | undefined | null): string {
  const ua = headers?.get("user-agent")
  if (!ua) return ""
  const head = ua.length > SCAN_WINDOW ? ua.slice(0, SCAN_WINDOW) : ua
  const end = head.search(/[\s/]/)
  return clip(end === -1 ? head : head.slice(0, end))
}

/**
 * Runs an API route handler and records one point for it. `point.detail` can be
 * set by the handler (e.g. a cache hit). A thrown error is recorded as 500 and
 * rethrown, so the route behaves exactly as without metrics. With metrics off
 * the handler runs with no extra work at all.
 */
export async function withApiMetric(
  surface: MetricSurface,
  route: string,
  request: Request,
  run: (point: { detail: string }) => Promise<Response>
): Promise<Response> {
  const sink = metricsSink()
  const point = { detail: "" }
  if (!sink) return run(point)
  const started = performance.now()
  let status = 500
  try {
    const response = await run(point)
    status = response.status
    return response
  } finally {
    try {
      recordApiMetric(sink, {
        surface,
        route,
        outcome: String(status),
        client: uaProduct(request.headers),
        detail: point.detail,
        durationMs: performance.now() - started
      })
    } catch {
      // Never let a metric replace the route's own result or error.
    }
  }
}

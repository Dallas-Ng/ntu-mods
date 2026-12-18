import { env } from "cloudflare:workers"

// Long-term usage counts for the public API and /mcp, written to the Workers
// Analytics Engine dataset `ntu_mods_api_metrics` (binding `API_METRICS`).
// Queries and the full schema: docs/metrics.md.
//
// One data point per measured request or tool call. Columns are positional
// and permanent: APPEND new blobs/doubles at the end, never reorder or reuse
// one, and bump METRIC_SCHEMA_VERSION when a column's meaning changes. Any new
// field needs a privacy policy check (/privacy). tests/lib/server/metrics.test.ts
// pins this layout.
//
//   index1   surface   sampling key; one of MetricSurface
//   blob1    surface   copy of index1, so it survives if the index ever changes
//   blob2    route     tool name ("mcp"), JSON-RPC method ("mcp_http"; "" if
//                      rejected before parsing), else an ApiRoute
//   blob3    outcome   MetricOutcome, the same set on every surface
//   blob4    client    MCP client name, else the User-Agent product token
//   blob5    detail    "hit" | "miss" where the worker checks its own cache, else ""
//   blob6    schema    METRIC_SCHEMA_VERSION
//   double1  duration  ms of wall time; Workers clocks only move on I/O, so
//                      CPU-only work reads as 0
//   double2  count     always 1: SUM(_sample_interval * double2) counts requests
//   double3  status    HTTP status, or 0 for a tool call (it has none)
//
// Privacy, as with logCall() in mcp/server.ts: never IPs, cookies, arguments,
// search text, request bodies or raw path segments such as module codes. Every
// blob is a bounded value or a client label cut to 40 characters.
//
// writeDataPoint() is fire-and-forget (no await, no I/O on the response path).
// metricsSink() turns writes off without a binding, with API_METRICS_DISABLED,
// or for a minute after writeDataPoint throws.

export const METRIC_SCHEMA_VERSION = "1"

export type MetricSurface =
  "mcp" | "mcp_http" | "module_api" | "vacancies" | "vacancy_history"

/** Route names for the non-MCP surfaces; tool and method names come from MCP. */
export type ApiRoute = "get_module" | "feed" | "history"

export type MetricOutcome =
  | "ok" // 2xx/3xx, or a tool call that returned a result
  | "client_error" // 4xx other than 429
  | "rate_limited" // 429
  | "server_error" // 5xx
  | "tool_error" // tool rejected the input (e.g. unknown semester)
  | "error" // tool failed unexpectedly

export type MetricDetail = "" | "hit" | "miss"

export interface ApiMetricPoint {
  surface: MetricSurface
  route: string
  outcome: MetricOutcome
  /** HTTP status; omit for tool calls. */
  status?: number
  client?: string | null
  detail?: MetricDetail
  durationMs: number
}

/** The outcome class of an HTTP status. */
export function httpOutcome(status: number): MetricOutcome {
  if (status < 400) return "ok"
  if (status === 429) return "rate_limited"
  return status < 500 ? "client_error" : "server_error"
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
        clip(point.detail),
        METRIC_SCHEMA_VERSION
      ],
      doubles: [Number.isFinite(ms) ? ms : 0, 1, point.status ?? 0]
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
  route: ApiRoute,
  request: Request,
  run: (point: { detail: MetricDetail }) => Promise<Response>
): Promise<Response> {
  const sink = metricsSink()
  const point: { detail: MetricDetail } = { detail: "" }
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
        outcome: httpOutcome(status),
        status,
        client: uaProduct(request.headers),
        detail: point.detail,
        durationMs: performance.now() - started
      })
    } catch {
      // Never let a metric replace the route's own result or error.
    }
  }
}

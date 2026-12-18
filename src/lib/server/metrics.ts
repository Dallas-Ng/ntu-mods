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
// writeDataPoint() is fire-and-forget (no await, no I/O on the response path),
// and a missing binding (local dev, previews, tests) is a silent no-op.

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

// Printable ASCII only: drops control characters and never splits a
// surrogate pair. Client labels are caller-supplied.
const clip = (value: string | null | undefined) =>
  typeof value === "string"
    ? value.replace(/[^\x20-\x7E]/g, "").slice(0, MAX_BLOB_LENGTH)
    : ""

/** Writes one point. Never throws, so metrics can never break a response. */
export function recordApiMetric(
  dataset: AnalyticsEngineDataset | undefined,
  point: ApiMetricPoint
): void {
  if (!dataset) return
  try {
    const ms = Number.isFinite(point.durationMs)
      ? Math.max(0, Math.round(point.durationMs))
      : 0
    dataset.writeDataPoint({
      indexes: [point.surface],
      blobs: [
        point.surface,
        clip(point.route),
        clip(point.outcome),
        clip(point.client),
        clip(point.detail)
      ],
      doubles: [ms, 1]
    })
  } catch {
    // Metrics are best effort.
  }
}

/** The User-Agent's first product token ("curl/8.5" gives "curl"), clipped. */
export function uaProduct(headers: Headers | undefined | null): string {
  return clip(headers?.get("user-agent")?.split(/[\s/]/)[0])
}

/**
 * Runs an API route handler and records one point for it. `point.detail` can be
 * set by the handler (e.g. a cache hit). A thrown error is recorded as 500 and
 * rethrown, so the route behaves exactly as without metrics.
 */
export async function withApiMetric(
  surface: MetricSurface,
  route: string,
  request: Request,
  run: (point: { detail: string }) => Promise<Response>
): Promise<Response> {
  const started = performance.now()
  const point = { detail: "" }
  let status = 500
  try {
    const response = await run(point)
    status = response.status
    return response
  } finally {
    recordApiMetric(env.API_METRICS, {
      surface,
      route,
      outcome: String(status),
      client: uaProduct(request.headers),
      detail: point.detail,
      durationMs: performance.now() - started
    })
  }
}

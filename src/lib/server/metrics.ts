import { env } from "cloudflare:workers"

// Usage counts in Workers Analytics Engine; schema and queries: docs/metrics.md.
// Columns are positional and permanent: append, never reorder or reuse, bump
// METRIC_SCHEMA_VERSION when a meaning changes, and check /privacy before adding
// a field. metrics.test.ts pins the layout.
//
//   index1 surface   blob1 surface   blob2 route   blob3 outcome   blob4 client
//   blob5 detail     blob6 version   double1 ms    double2 1       double3 status
//
// Never IPs, cookies, arguments, search text, bodies or module codes.

export const METRIC_SCHEMA_VERSION = "1"

export type MetricSurface =
  | "mcp"
  | "mcp_http"
  | "module_api"
  | "programme_au"
  | "vacancies"
  | "vacancy_history"
  | "walk"

export type MetricOutcome =
  | "ok"
  | "client_error"
  | "rate_limited"
  | "server_error"
  | "tool_error"
  | "error"

export type MetricDetail = "" | "hit" | "miss"

export interface ApiMetricPoint {
  surface: MetricSurface
  route: string
  outcome: MetricOutcome
  status?: number
  client?: string
  detail?: MetricDetail
  durationMs: number
}

export const MAX_BLOB_LENGTH = 40

// Caller-supplied labels can be kilobytes: cut before the regex so the work per
// request is constant. Printable ASCII only, so no control characters.
const clip = (value: string | undefined) =>
  value
    ? value
        .slice(0, MAX_BLOB_LENGTH * 4)
        .replace(/[^\x20-\x7E]/g, "")
        .slice(0, MAX_BLOB_LENGTH)
    : ""

export const uaProduct = (headers: Headers | undefined) =>
  clip(headers?.get("user-agent")?.split(/[\s/]/, 1)[0])

export const httpOutcome = (status: number): MetricOutcome =>
  status < 400
    ? "ok"
    : status === 429
      ? "rate_limited"
      : status < 500
        ? "client_error"
        : "server_error"

// A throwing writeDataPoint pauses writes for a minute rather than costing an
// exception on every request.
let pausedUntil = 0
export const resetMetricsBreaker = () => (pausedUntil = 0)

export function metricsSink(): AnalyticsEngineDataset | undefined {
  if (env.API_METRICS_DISABLED || Date.now() < pausedUntil) return undefined
  return env.API_METRICS
}

// writeDataPoint only queues; the runtime sends after the response, so there is
// nothing to await or retry.
export function recordApiMetric(
  dataset: AnalyticsEngineDataset | undefined,
  p: ApiMetricPoint
): void {
  if (!dataset) return
  try {
    dataset.writeDataPoint({
      indexes: [p.surface],
      blobs: [
        p.surface,
        clip(p.route),
        p.outcome,
        clip(p.client),
        p.detail ?? "",
        METRIC_SCHEMA_VERSION
      ],
      doubles: [Math.max(0, Math.round(p.durationMs)) || 0, 1, p.status ?? 0]
    })
  } catch {
    pausedUntil = Date.now() + 60_000
  }
}

export interface MetricContext {
  route: string
  client?: string
  detail: MetricDetail
}

// A throw is recorded as a 500 and rethrown, so the route behaves as without
// metrics. With metrics off the handler runs with no extra work.
export async function withApiMetric(
  surface: MetricSurface,
  route: string,
  request: Request,
  run: (metric: MetricContext) => Promise<Response>
): Promise<Response> {
  const metric: MetricContext = { route, detail: "" }
  const sink = metricsSink()
  if (!sink) return run(metric)
  const started = performance.now()
  let status = 500
  try {
    const response = await run(metric)
    status = response.status
    return response
  } finally {
    recordApiMetric(sink, {
      surface,
      route: metric.route,
      outcome: httpOutcome(status),
      status,
      client: metric.client ?? uaProduct(request.headers),
      detail: metric.detail,
      durationMs: performance.now() - started
    })
  }
}

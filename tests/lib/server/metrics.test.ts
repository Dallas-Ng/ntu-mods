import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  httpOutcome,
  MAX_BLOB_LENGTH,
  metricsSink,
  recordApiMetric,
  resetMetricsBreaker,
  uaProduct,
  withApiMetric,
  type ApiMetricPoint
} from "@/lib/server/metrics"

const dataset = () => ({ writeDataPoint: vi.fn() })
const point: ApiMetricPoint = {
  surface: "mcp",
  route: "x",
  outcome: "ok",
  durationMs: 1
}

afterEach(() => {
  delete env.API_METRICS
  delete env.API_METRICS_DISABLED
  resetMetricsBreaker()
  vi.useRealTimers()
})

describe("recordApiMetric", () => {
  // Columns are positional and permanent. If this fails, append instead, and
  // bump METRIC_SCHEMA_VERSION if a meaning changed.
  it("keeps the schema v1 column layout", () => {
    const ds = dataset()
    recordApiMetric(ds, {
      surface: "module_api",
      route: "get_module",
      outcome: "ok",
      status: 200,
      client: "curl",
      detail: "miss",
      durationMs: 12.6
    })
    expect(ds.writeDataPoint).toHaveBeenCalledExactlyOnceWith({
      indexes: ["module_api"],
      blobs: ["module_api", "get_module", "ok", "curl", "miss", "1"],
      doubles: [13, 1, 200]
    })
  })

  it("clips labels to printable ASCII and bad durations to 0", () => {
    const ds = dataset()
    recordApiMetric(ds, { ...point, client: "a\n\u0000🙂é" + "c".repeat(80) })
    recordApiMetric(ds, { ...point, durationMs: Number.NaN })
    recordApiMetric(ds, { ...point, durationMs: -5 })
    const [a, b, c] = ds.writeDataPoint.mock.calls.map((call) => call[0])
    expect(a.blobs[3]).toBe("a" + "c".repeat(MAX_BLOB_LENGTH - 1))
    expect([b.doubles, c.doubles]).toEqual([
      [0, 1, 0],
      [0, 1, 0]
    ])
  })

  it("classes HTTP statuses the same way on every surface", () => {
    expect([200, 308, 404, 429, 503].map(httpOutcome)).toEqual([
      "ok",
      "ok",
      "client_error",
      "rate_limited",
      "server_error"
    ])
  })

  it("never throws, and pauses writes for a minute after a failure", () => {
    vi.useFakeTimers()
    const ds = {
      writeDataPoint: () => {
        throw new Error("boom")
      }
    }
    env.API_METRICS = ds
    expect(() => recordApiMetric(undefined, point)).not.toThrow()
    expect(() => recordApiMetric(metricsSink(), point)).not.toThrow()
    expect(metricsSink()).toBeUndefined()
    vi.advanceTimersByTime(60_001)
    expect(metricsSink()).toBe(ds)
  })
})

describe("metricsSink", () => {
  it("is off without a binding or with the kill switch", () => {
    expect(metricsSink()).toBeUndefined()
    env.API_METRICS = dataset()
    expect(metricsSink()).toBe(env.API_METRICS)
    env.API_METRICS_DISABLED = "1"
    expect(metricsSink()).toBeUndefined()
  })
})

describe("uaProduct", () => {
  it("keeps the first product token, with constant work on huge input", () => {
    const ua = (value: string) =>
      uaProduct(new Headers({ "user-agent": value }))
    expect(ua("curl/8.5.0 (x86_64)")).toBe("curl")
    expect(ua("x".repeat(16_000))).toBe("x".repeat(MAX_BLOB_LENGTH))
    expect(uaProduct(undefined)).toBe("")
  })
})

describe("withApiMetric", () => {
  const request = new Request("https://ntumods.com/api/vacancies", {
    headers: {
      "user-agent": "Mozilla/5.0",
      "cf-connecting-ip": "203.0.113.7",
      cookie: "ph=secret"
    }
  })

  it("records status, client and the detail the handler sets", async () => {
    const ds = dataset()
    env.API_METRICS = ds
    await withApiMetric("vacancies", "feed", request, async (m) => {
      m.detail = "hit"
      return new Response("{}")
    })
    const written = ds.writeDataPoint.mock.calls[0][0]
    expect(written.blobs).toEqual([
      "vacancies",
      "feed",
      "ok",
      "Mozilla",
      "hit",
      "1"
    ])
    expect(JSON.stringify(written)).not.toMatch(/203\.0\.113\.7|secret/)
  })

  it("records a thrown handler as 500 and rethrows", async () => {
    const ds = dataset()
    env.API_METRICS = ds
    await expect(
      withApiMetric("vacancy_history", "history", request, async () => {
        throw new Error("D1 down")
      })
    ).rejects.toThrow("D1 down")
    const written = ds.writeDataPoint.mock.calls[0][0]
    expect([written.blobs[2], written.doubles[2]]).toEqual([
      "server_error",
      500
    ])
  })

  it("does not touch the request when metrics are off", async () => {
    const get = vi.fn()
    const res = await withApiMetric(
      "module_api",
      "get_module",
      { headers: { get } } as unknown as Request,
      async () => new Response(null, { status: 404 })
    )
    expect(res.status).toBe(404)
    expect(get).not.toHaveBeenCalled()
  })
})

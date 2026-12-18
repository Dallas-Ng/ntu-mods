import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  httpOutcome,
  MAX_BLOB_LENGTH,
  METRIC_SCHEMA_VERSION,
  metricsSink,
  recordApiMetric,
  resetMetricsBreaker,
  uaProduct,
  withApiMetric
} from "@/lib/server/metrics"

const dataset = () => ({ writeDataPoint: vi.fn() })

afterEach(() => {
  delete env.API_METRICS
  delete env.API_METRICS_DISABLED
  resetMetricsBreaker()
  vi.useRealTimers()
})

describe("recordApiMetric", () => {
  // Columns are positional and permanent in Analytics Engine. If this test
  // fails, you moved or repurposed a column: append instead, and bump
  // METRIC_SCHEMA_VERSION if a meaning changed (see metrics.ts).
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
    expect(METRIC_SCHEMA_VERSION).toBe("1")
    expect(ds.writeDataPoint).toHaveBeenCalledExactlyOnceWith({
      indexes: ["module_api"],
      blobs: ["module_api", "get_module", "ok", "curl", "miss", "1"],
      doubles: [13, 1, 200]
    })
  })

  it("fills missing client and detail with empty strings", () => {
    const ds = dataset()
    recordApiMetric(ds, {
      surface: "mcp",
      route: "list_semesters",
      outcome: "ok",
      client: undefined,
      durationMs: 3
    })
    expect(ds.writeDataPoint.mock.calls[0][0].blobs).toEqual([
      "mcp",
      "list_semesters",
      "ok",
      "",
      "",
      "1"
    ])
  })

  it("truncates long blobs", () => {
    const ds = dataset()
    recordApiMetric(ds, {
      surface: "mcp",
      route: "r".repeat(80),
      outcome: "ok",
      client: "c".repeat(80),
      durationMs: 1
    })
    const blobs = ds.writeDataPoint.mock.calls[0][0].blobs as string[]
    expect(blobs.slice(1).every((b) => b.length <= MAX_BLOB_LENGTH)).toBe(true)
    expect(blobs[3]).toBe("c".repeat(MAX_BLOB_LENGTH))
  })

  it("drops control and non-ASCII characters from labels", () => {
    const ds = dataset()
    recordApiMetric(ds, {
      surface: "mcp",
      route: "x",
      outcome: "ok",
      client: "bad\nclient\u0000🙂é",
      durationMs: 1
    })
    expect(ds.writeDataPoint.mock.calls[0][0].blobs[3]).toBe("badclient")
  })

  it("clamps bad durations to a non-negative number", () => {
    const ds = dataset()
    const base = {
      surface: "vacancies",
      route: "feed",
      outcome: "ok"
    } as const
    recordApiMetric(ds, { ...base, durationMs: Number.NaN })
    recordApiMetric(ds, { ...base, durationMs: -5 })
    expect(ds.writeDataPoint.mock.calls.map((c) => c[0].doubles)).toEqual([
      [0, 1, 0],
      [0, 1, 0]
    ])
  })

  it("classes HTTP statuses the same way on every surface", () => {
    expect([200, 308, 400, 404, 413, 429, 500, 503].map(httpOutcome)).toEqual([
      "ok",
      "ok",
      "client_error",
      "client_error",
      "client_error",
      "rate_limited",
      "server_error",
      "server_error"
    ])
  })

  it("is a no-op without a binding", () => {
    expect(() =>
      recordApiMetric(undefined, {
        surface: "mcp",
        route: "x",
        outcome: "ok",
        durationMs: 1
      })
    ).not.toThrow()
  })

  it("never throws when writeDataPoint fails", () => {
    const ds = {
      writeDataPoint: vi.fn(() => {
        throw new Error("boom")
      })
    }
    expect(() =>
      recordApiMetric(ds, {
        surface: "mcp",
        route: "x",
        outcome: "ok",
        durationMs: 1
      })
    ).not.toThrow()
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

  it("pauses writes for a minute after writeDataPoint throws", () => {
    vi.useFakeTimers()
    const ds = {
      writeDataPoint: vi.fn(() => {
        throw new Error("boom")
      })
    }
    env.API_METRICS = ds
    recordApiMetric(metricsSink(), {
      surface: "mcp",
      route: "x",
      outcome: "ok",
      durationMs: 1
    })
    expect(metricsSink()).toBeUndefined()
    vi.advanceTimersByTime(60_001)
    expect(metricsSink()).toBe(ds)
  })
})

describe("uaProduct", () => {
  it("does constant work on a huge User-Agent", () => {
    const headers = new Headers({ "user-agent": "x".repeat(16_000) })
    expect(uaProduct(headers)).toBe("x".repeat(MAX_BLOB_LENGTH))
  })

  it("keeps only the first product token", () => {
    const headers = new Headers({ "user-agent": "curl/8.5.0 (x86_64)" })
    expect(uaProduct(headers)).toBe("curl")
  })

  it("returns an empty string without a User-Agent", () => {
    expect(uaProduct(new Headers())).toBe("")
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
    const res = await withApiMetric("vacancies", "feed", request, async (m) => {
      m.detail = "hit"
      return new Response("{}", { status: 200 })
    })
    expect(res.status).toBe(200)
    const point = ds.writeDataPoint.mock.calls[0][0]
    expect(point.blobs).toEqual([
      "vacancies",
      "feed",
      "ok",
      "Mozilla",
      "hit",
      "1"
    ])
    expect(point.doubles[2]).toBe(200)
    expect(JSON.stringify(point)).not.toMatch(/203\.0\.113\.7|secret/)
  })

  it("records a thrown handler as 500 and rethrows", async () => {
    const ds = dataset()
    env.API_METRICS = ds
    await expect(
      withApiMetric("vacancy_history", "history", request, async () => {
        throw new Error("D1 down")
      })
    ).rejects.toThrow("D1 down")
    expect(ds.writeDataPoint.mock.calls[0][0].blobs[2]).toBe("server_error")
    expect(ds.writeDataPoint.mock.calls[0][0].doubles[2]).toBe(500)
  })

  it("does not touch the request when metrics are off", async () => {
    const get = vi.fn()
    const req = { headers: { get } } as unknown as Request
    await withApiMetric("module_api", "get_module", req, () =>
      Promise.resolve(new Response(null))
    )
    expect(get).not.toHaveBeenCalled()
  })

  it("serves normally without a binding", async () => {
    const res = await withApiMetric("module_api", "get_module", request, () =>
      Promise.resolve(new Response(null, { status: 404 }))
    )
    expect(res.status).toBe(404)
  })
})

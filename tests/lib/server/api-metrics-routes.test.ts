import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GET } from "@/astro/pages/api/vacancies"

afterEach(() => {
  delete env.API_METRICS
  vi.unstubAllGlobals()
})

describe("/api/vacancies metrics", () => {
  it("returns the cached response unchanged and records a hit", async () => {
    const cached = new Response('{"semester":"2026;2"}', {
      headers: { "x-test": "cached" }
    })
    vi.stubGlobal("caches", { default: { match: async () => cached } })
    const ds = { writeDataPoint: vi.fn() }
    env.API_METRICS = ds
    const url = new URL("https://ntumods.com/api/vacancies")
    const request = new Request(url, { headers: { "user-agent": "curl/8" } })

    const res = await GET({ url, request } as Parameters<typeof GET>[0])

    expect(res).toBe(cached)
    expect(ds.writeDataPoint.mock.calls[0][0].blobs).toEqual([
      "vacancies",
      "feed",
      "ok",
      "curl",
      "hit",
      "1"
    ])
  })
})

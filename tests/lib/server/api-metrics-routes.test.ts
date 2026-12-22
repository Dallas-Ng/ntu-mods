import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GET as getProgrammeAu } from "@/astro/pages/api/programme-au"
import { GET as getVacancies } from "@/astro/pages/api/vacancies"
import { GET as getVacancyHistory } from "@/astro/pages/api/vacancy-history"

afterEach(() => {
  delete env.API_METRICS
  delete env.DB
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("/api/vacancies metrics & headers", () => {
  it("returns the cached response unchanged and records a hit", async () => {
    const cached = new Response('{"semester":"2026;2"}', {
      headers: { "x-test": "cached" }
    })
    vi.stubGlobal("caches", { default: { match: async () => cached } })
    const ds = { writeDataPoint: vi.fn() }
    env.API_METRICS = ds
    const url = new URL("https://ntumods.com/api/vacancies")
    const request = new Request(url, { headers: { "user-agent": "curl/8" } })

    const res = await getVacancies({ url, request } as Parameters<
      typeof getVacancies
    >[0])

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

  it("sets CORS and noindex headers on a miss", async () => {
    vi.stubGlobal("caches", {
      default: { match: async () => undefined, put: vi.fn() }
    })
    const url = new URL("https://ntumods.com/api/vacancies")
    const request = new Request(url)
    const res = await getVacancies({ url, request } as Parameters<
      typeof getVacancies
    >[0])
    expect(res.status).toBe(200)
    expect(res.headers.get("access-control-allow-origin")).toBe("*")
    expect(res.headers.get("x-robots-tag")).toBe("noindex")
    expect(res.headers.get("content-type")).toBe(
      "application/json; charset=utf-8"
    )
  })
})

describe("/api/programme-au", () => {
  it("supports limit, shown, noPhysics=0 and records programme_au metrics", async () => {
    const ds = { writeDataPoint: vi.fn() }
    env.API_METRICS = ds
    const url = new URL(
      "https://ntumods.com/api/programme-au?q=accountancy&limit=2&noPhysics=0"
    )
    const request = new Request(url, { headers: { "user-agent": "curl/8" } })
    const res = await getProgrammeAu({ url, request } as Parameters<
      typeof getProgrammeAu
    >[0])
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      count: number
      shown: number
      programmes: unknown[]
    }
    expect(body.count).toBeGreaterThan(2)
    expect(body.shown).toBe(2)
    expect(body.programmes).toHaveLength(2)
    expect(ds.writeDataPoint.mock.calls[0][0].blobs[0]).toBe("programme_au")
  })

  it("rejects invalid limit and noPhysics values with 400", async () => {
    const badLimit = new URL("https://ntumods.com/api/programme-au?limit=0")
    const resLimit = await getProgrammeAu({
      url: badLimit,
      request: new Request(badLimit)
    } as Parameters<typeof getProgrammeAu>[0])
    expect(resLimit.status).toBe(400)

    const badFlag = new URL(
      "https://ntumods.com/api/programme-au?noPhysics=maybe"
    )
    const resFlag = await getProgrammeAu({
      url: badFlag,
      request: new Request(badFlag)
    } as Parameters<typeof getProgrammeAu>[0])
    expect(resFlag.status).toBe(400)
  })
})

describe("/api/vacancy-history", () => {
  it("returns 503 with no-store and does not cache when D1 fails", async () => {
    const put = vi.fn()
    vi.stubGlobal("caches", {
      default: { match: async () => undefined, put }
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('["SC1003"]', { status: 200 }))
    )
    vi.spyOn(console, "error").mockImplementation(() => {})
    env.DB = {
      prepare: () => ({
        bind: () => ({
          all: async () => {
            throw new Error("D1 unavailable")
          }
        })
      })
    } as unknown as D1Database

    const url = new URL("https://ntumods.com/api/vacancy-history?code=SC1003")
    const res = await getVacancyHistory({
      url,
      request: new Request(url)
    } as Parameters<typeof getVacancyHistory>[0])
    expect(res.status).toBe(503)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(res.headers.get("retry-after")).toBe("30")
    expect(put).not.toHaveBeenCalled()
  })
})

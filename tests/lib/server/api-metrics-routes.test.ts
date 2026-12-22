import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GET as getProgrammeAu } from "@/astro/pages/api/programme-au"
import { GET as getVacancies } from "@/astro/pages/api/vacancies"
import { GET as getVacancyHistory } from "@/astro/pages/api/vacancy-history"
import { vacancyFeedResponse } from "@/lib/server/vacancy/feed"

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

  it("sets CORS, Expose-Headers and noindex headers on a miss and on shared cache writes", async () => {
    vi.stubGlobal("caches", {
      default: { match: async () => undefined, put: vi.fn() }
    })
    const url = new URL("https://ntumods.com/api/vacancies")
    const request = new Request(url)
    const res = await getVacancies({ url, request } as Parameters<
      typeof getVacancies
    >[0])
    for (const candidate of [
      res,
      vacancyFeedResponse({
        semester: "2026_2",
        mode: "registration",
        intervalMinutes: 10,
        courses: {}
      })
    ]) {
      expect(candidate.status).toBe(200)
      expect(candidate.headers.get("access-control-allow-origin")).toBe("*")
      expect(candidate.headers.get("access-control-expose-headers")).toBe(
        "Retry-After"
      )
      expect(candidate.headers.get("x-robots-tag")).toBe("noindex")
      expect(candidate.headers.get("content-type")).toBe(
        "application/json; charset=utf-8"
      )
    }
  })
})

describe("/api/programme-au", () => {
  it("supports noPhysics=0 and records programme_au metrics", async () => {
    const ds = { writeDataPoint: vi.fn() }
    env.API_METRICS = ds
    const url = new URL(
      "https://ntumods.com/api/programme-au?q=accountancy&noPhysics=0"
    )
    const request = new Request(url, { headers: { "user-agent": "curl/8" } })
    const res = await getProgrammeAu({ url, request } as Parameters<
      typeof getProgrammeAu
    >[0])
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      count: number
      programmes: unknown[]
    }
    expect(body.count).toBeGreaterThan(0)
    expect(body.programmes).toHaveLength(body.count)
    expect(ds.writeDataPoint.mock.calls[0][0].blobs[0]).toBe("programme_au")
  })

  it.each(["noPhysics=maybe", "includeYears=maybe"])(
    "rejects %s with 400",
    async (query) => {
      const url = new URL(`https://ntumods.com/api/programme-au?${query}`)
      const res = await getProgrammeAu({
        url,
        request: new Request(url)
      } as Parameters<typeof getProgrammeAu>[0])
      expect(res.status).toBe(400)
    }
  )

  it("returns 404 for an unknown cohort", async () => {
    const url = new URL("https://ntumods.com/api/programme-au?cohort=1999-2000")
    const res = await getProgrammeAu({
      url,
      request: new Request(url)
    } as Parameters<typeof getProgrammeAu>[0])
    expect(res.status).toBe(404)
  })
})

describe("/api/vacancy-history", () => {
  it("returns no-store and skips edge cache when no sweep has run yet", async () => {
    const put = vi.fn()
    vi.stubGlobal("caches", {
      default: { match: async () => undefined, put }
    })
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response('["SC1003"]', { status: 200 }))
    )
    const url = new URL("https://ntumods.com/api/vacancy-history?code=SC1003")
    const res = await getVacancyHistory({
      url,
      request: new Request(url)
    } as Parameters<typeof getVacancyHistory>[0])
    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(put).not.toHaveBeenCalled()
  })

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

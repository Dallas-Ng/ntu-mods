import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GET as getProgrammeAu } from "@/astro/pages/api/programme-au"
import { GET as getVacancies } from "@/astro/pages/api/vacancies"
import { GET as getVacancyHistory } from "@/astro/pages/api/vacancy-history"
import { buildOpenApi } from "@/lib/openapi"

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

  it("sets CORS, Expose-Headers and noindex headers on a miss", async () => {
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
    expect(res.headers.get("access-control-expose-headers")).toBe("Retry-After")
    expect(res.headers.get("x-robots-tag")).toBe("noindex")
    expect(res.headers.get("content-type")).toBe(
      "application/json; charset=utf-8"
    )
  })
})

describe("/api/programme-au", () => {
  const get = async (query: string) => {
    const url = new URL(`https://ntumods.com/api/programme-au?${query}`)
    const request = new Request(url, { headers: { "user-agent": "curl/8" } })
    const res = await getProgrammeAu({ url, request } as Parameters<
      typeof getProgrammeAu
    >[0])
    return { res, body: (await res.json()) as Record<string, unknown> }
  }
  const programmes = (body: Record<string, unknown>) =>
    body.programmes as { id: string; years?: unknown[] }[]
  const id = "single-major/accountancy-group-a"

  it("filters by query and records programme_au metrics", async () => {
    const ds = { writeDataPoint: vi.fn() }
    env.API_METRICS = ds
    const { res, body } = await get("query=accountancy&noPhysics=0&limit=5")
    expect(res.status).toBe(200)
    expect(body.total).toBeGreaterThan(5)
    expect(body.shown).toBe(5)
    expect(programmes(body)).toHaveLength(5)
    expect(ds.writeDataPoint.mock.calls[0][0].blobs[0]).toBe("programme_au")
  })

  it.each([
    ["", 25],
    ["limit=", 25],
    ["limit=abc", 25],
    ["limit=500", 100]
  ])("returns a capped list for ?%s", async (query, shown) => {
    const { res, body } = await get(query)
    expect(res.status).toBe(200)
    expect(body.shown).toBe(shown)
    expect(body.total).toBeGreaterThan(100)
  })

  it("returns the documented shape with and without id", async () => {
    const list = await get("query=accountancy")
    const one = await get(`id=${id}`)
    const { ProgrammeAuResponse, ProgrammeAuProgramme } = buildOpenApi({
      indexSemester: "2026_2",
      examSemester: null
    }).components.schemas
    for (const { body } of [list, one]) {
      expect(Object.keys(body).sort()).toEqual(
        [...ProgrammeAuResponse.required].sort()
      )
      for (const programme of programmes(body)) {
        expect(Object.keys(ProgrammeAuProgramme.properties)).toEqual(
          expect.arrayContaining(Object.keys(programme))
        )
        expect(Object.keys(programme)).toEqual(
          expect.arrayContaining(ProgrammeAuProgramme.required)
        )
      }
    }
    expect(one.body).toMatchObject({ total: 1, shown: 1 })
    expect(programmes(one.body)[0].id).toBe(id)
    expect(programmes(one.body)[0].years?.length).toBeGreaterThan(0)
  })

  it("leaves years out with includeYears=0", async () => {
    const { body } = await get(`id=${id}&includeYears=0`)
    expect(programmes(body)[0].years).toBeUndefined()
  })

  it.each([
    ["q=accountancy", "Unknown parameter q."],
    ["noPhysics=constructor", "noPhysics must be 1, true, 0 or false."],
    ["includeYears=__proto__", "includeYears must be 1, true, 0 or false."],
    ["category=nope", "category"],
    ["category=nope&category=usp", "Pass category only once."],
    [`query=${"x".repeat(101)}`, "query"]
  ])("rejects ?%s with 400 naming the problem", async (query, message) => {
    const { res, body } = await get(query)
    expect(res.status).toBe(400)
    expect(body.error).toContain(message)
  })

  it("returns 404 for an unknown id or cohort", async () => {
    expect((await get("id=not/real")).res.status).toBe(404)
    const { res, body } = await get("cohort=1999-2000")
    expect(res.status).toBe(404)
    expect(body.error).toContain("2026-2027")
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

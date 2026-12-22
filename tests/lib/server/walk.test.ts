import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import { GET as getWalk } from "@/astro/pages/api/walk"
import { pointWalk } from "@/lib/venue-map"

afterEach(() => {
  delete env.API_METRICS
  delete env.DB
  delete env.WALK_LIMITER
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const call = async (query: string) => {
  const url = new URL(`https://ntumods.com/api/walk?${query}`)
  return getWalk({ url, request: new Request(url) } as Parameters<
    typeof getWalk
  >[0])
}

describe("/api/walk", () => {
  it("returns a zero-length walk without calling upstream for identical points", async () => {
    const match = vi.fn()
    const put = vi.fn()
    vi.stubGlobal("caches", { default: { match, put } })
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    const point = "103.680353,1.346624,-2&b=103.680353,1.346624,-2"

    const res = await call(`a=${point}`)

    expect(res.status).toBe(200)
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=86400, s-maxage=31536000"
    )
    expect(res.headers.get("x-robots-tag")).toBe("noindex")
    expect(await res.json()).toEqual(
      pointWalk({ lon: 103.680353, lat: 1.346624, z: -2 })
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(match).not.toHaveBeenCalled()
    expect(put).not.toHaveBeenCalled()
  })

  it("still routes a normal pair through upstream", async () => {
    const put = vi.fn()
    vi.stubGlobal("caches", {
      default: { match: async () => undefined, put }
    })
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            path: {
              features: [
                {
                  geometry: {
                    coordinates: [
                      [103.68, 1.35],
                      [103.6801, 1.3501]
                    ]
                  },
                  properties: {
                    m: 15.2,
                    z: 0,
                    timeEstimateSeconds: 12,
                    flags: []
                  }
                }
              ]
            }
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
    )
    vi.stubGlobal("fetch", fetchMock)

    const res = await call("a=103.68,1.35,0&b=103.681,1.351,0")

    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await res.json()).toEqual({
      metres: 15,
      seconds: 12,
      segments: [{ z: 0, pts: [103.68, 1.35, 103.6801, 1.3501] }],
      changes: []
    })
  })
})

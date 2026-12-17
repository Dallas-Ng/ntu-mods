import { afterEach, describe, expect, it, vi } from "vitest"

import {
  fetchCachedJson,
  REVALIDATE_AFTER_MS,
  SAME_VERSION_REVALIDATE_AFTER_MS
} from "@/lib/data-cache"

class MemoryCache {
  readonly store = new Map<string, Response>()

  async match(request: string) {
    const response = this.store.get(String(request))
    return response ? response.clone() : undefined
  }

  async put(request: string, response: Response) {
    this.store.set(String(request), response.clone())
  }
}

function jsonResponse(body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json", ...headers }
  })
}

function stubCaches(cache: MemoryCache) {
  vi.stubGlobal("caches", {
    open: vi.fn(async () => cache)
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("fetchCachedJson", () => {
  it("fetches on a miss and stores the response", async () => {
    const cache = new MemoryCache()
    stubCaches(cache)
    const fetchMock = vi.fn(async () =>
      jsonResponse({ modules: [1] }, { etag: '"v1"' })
    )
    vi.stubGlobal("fetch", fetchMock)

    const data = await fetchCachedJson<{ modules: number[] }>(
      "/data/api/modules.json"
    )

    expect(data).toEqual({ modules: [1] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const stored = cache.store.get("/data/api/modules.json")
    expect(stored).toBeDefined()
    expect(await stored!.clone().json()).toEqual({ modules: [1] })
  })

  it("returns a cache hit immediately and leaves it alone on a 304", async () => {
    const cache = new MemoryCache()
    stubCaches(cache)
    await cache.put(
      "/data/api/indexes/2026_1.json",
      jsonResponse({ CZ2001: {} }, { etag: '"v1"' })
    )
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(null, { status: 304 })
    )
    vi.stubGlobal("fetch", fetchMock)
    const onUpdate = vi.fn()

    const data = await fetchCachedJson<Record<string, unknown>>(
      "/data/api/indexes/2026_1.json",
      { onUpdate }
    )

    expect(data).toEqual({ CZ2001: {} })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
      "If-None-Match": '"v1"'
    })
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it("revalidates in the background and reports newer data", async () => {
    const url = "/data/api/indexes/2026_1.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    await cache.put(url, jsonResponse({ CZ2001: {} }, { etag: '"v1"' }))
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ CZ2001: {}, CZ2002: {} }, { etag: '"v2"' })
      )
    )
    const onUpdate = vi.fn()

    const data = await fetchCachedJson<Record<string, unknown>>(url, {
      onUpdate
    })

    // Stale data answers the call...
    expect(data).toEqual({ CZ2001: {} })
    // ...and the fresh copy arrives after, replacing the stored entry.
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
    expect(onUpdate).toHaveBeenCalledWith({ CZ2001: {}, CZ2002: {} })
    const stored = await cache.match(url)
    expect(await stored!.json()).toEqual({ CZ2001: {}, CZ2002: {} })
  })

  it("updates when only the payload differs, since static files have no validators", async () => {
    const url = "/data/api/modules.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    await cache.put(url, jsonResponse({ modules: [1] }))
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ modules: [1, 2] }))
    )
    const onUpdate = vi.fn()

    await fetchCachedJson(url, { onUpdate })

    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
    expect(onUpdate).toHaveBeenCalledWith({ modules: [1, 2] })
  })

  it("skips the background check for a copy confirmed moments ago", async () => {
    const url = "/data/api/modules.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    const fetchMock = vi.fn(async () =>
      jsonResponse({ modules: [1] }, { etag: '"v1"' })
    )
    vi.stubGlobal("fetch", fetchMock)

    // The miss stores a stamped copy...
    await fetchCachedJson(url)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // ...so an immediate second read answers from cache with no request.
    await expect(fetchCachedJson(url)).resolves.toEqual({ modules: [1] })
    await new Promise((r) => setTimeout(r, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Once the copy is older than the window, it is checked again.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + REVALIDATE_AFTER_MS + 1)
    await fetchCachedJson(url)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })

  it("trusts a copy for a day when its own data version matches the page's", async () => {
    vi.stubEnv("PUBLIC_DATA_VERSION", "abc")
    const url = "/data/api/modules.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    const fetchMock = vi.fn(async () =>
      jsonResponse({ modules: [1] }, { etag: '"v1"', "x-data-version": "abc" })
    )
    vi.stubGlobal("fetch", fetchMock)

    await fetchCachedJson(url)
    const start = Date.now()
    vi.spyOn(Date, "now").mockReturnValue(start + REVALIDATE_AFTER_MS + 1)
    await fetchCachedJson(url)
    await new Promise((r) => setTimeout(r, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.spyOn(Date, "now").mockReturnValue(
      start + SAME_VERSION_REVALIDATE_AFTER_MS + 1
    )
    await fetchCachedJson(url)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })

  it("keeps the 10-minute check for data from another deploy", async () => {
    // An old tab, an archive page or a pre-deploy copy: the page's version
    // says nothing about the data, so only the data's own tag counts.
    vi.stubEnv("PUBLIC_DATA_VERSION", "new")
    const url = "/data/api/modules.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    const fetchMock = vi.fn(async () =>
      jsonResponse({ modules: [1] }, { etag: '"v1"', "x-data-version": "old" })
    )
    vi.stubGlobal("fetch", fetchMock)

    await fetchCachedJson(url)
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + REVALIDATE_AFTER_MS + 1)
    await fetchCachedJson(url)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
  })

  it("takes the data version a 304 vouches for", async () => {
    vi.stubEnv("PUBLIC_DATA_VERSION", "new")
    const url = "/data/api/modules.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    await cache.put(
      url,
      jsonResponse({ modules: [1] }, { etag: '"v1"', "x-data-version": "old" })
    )
    const fetchMock = vi.fn(
      async () =>
        new Response(null, {
          status: 304,
          headers: { "x-data-version": "new" }
        })
    )
    vi.stubGlobal("fetch", fetchMock)

    await fetchCachedJson(url)
    await vi.waitFor(() =>
      expect(cache.store.get(url)?.headers.get("x-data-version")).toBe("new")
    )
  })

  it("restamps the cached copy on a 304", async () => {
    const url = "/data/api/modules.json"
    const cache = new MemoryCache()
    stubCaches(cache)
    await cache.put(url, jsonResponse({ modules: [1] }, { etag: '"v1"' }))
    const fetchMock = vi.fn(async () => new Response(null, { status: 304 }))
    vi.stubGlobal("fetch", fetchMock)

    await fetchCachedJson(url)
    await vi.waitFor(() =>
      expect(
        cache.store.get(url)?.headers.get("x-ntumods-stored-at")
      ).toBeTruthy()
    )
    expect(await cache.store.get(url)!.clone().json()).toEqual({
      modules: [1]
    })
    expect(cache.store.get(url)!.headers.get("etag")).toBe('"v1"')

    await fetchCachedJson(url)
    await new Promise((r) => setTimeout(r, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("resolves a 404 as null only when allowed", async () => {
    const cache = new MemoryCache()
    stubCaches(cache)
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 404 }))
    )

    await expect(
      fetchCachedJson("/data/api/indexes/2099_1.json", { allow404: true })
    ).resolves.toBeNull()
    expect(cache.store.size).toBe(0)

    await expect(
      fetchCachedJson("/data/api/indexes/2099_1.json")
    ).rejects.toThrow("/data/api/indexes/2099_1.json 404")
  })

  it("falls back to a plain fetch when caches is unavailable", async () => {
    vi.stubGlobal("caches", undefined)
    const fetchMock = vi.fn(async () => jsonResponse({ modules: [1] }))
    vi.stubGlobal("fetch", fetchMock)

    const data = await fetchCachedJson("/data/api/modules.json")

    expect(data).toEqual({ modules: [1] })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]).toHaveLength(1)
  })

  it("falls back when opening the cache throws", async () => {
    vi.stubGlobal("caches", {
      open: vi.fn(async () => {
        throw new Error("SecurityError")
      })
    })
    const fetchMock = vi.fn(async () => jsonResponse({ modules: [1] }))
    vi.stubGlobal("fetch", fetchMock)

    await expect(fetchCachedJson("/data/api/modules.json")).resolves.toEqual({
      modules: [1]
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

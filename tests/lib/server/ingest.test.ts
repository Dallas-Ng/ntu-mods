import { afterEach, describe, expect, it, vi } from "vitest"

import { GET, POST } from "@/astro/pages/ingest/[...path]"

type IngestHandler = typeof GET

const invoke = (
  route: IngestHandler,
  path: string,
  request: Request,
  search = ""
) =>
  route({
    params: { path },
    request,
    url: new URL(`https://ntumods.com/ingest/${path}${search}`)
  } as unknown as Parameters<IngestHandler>[0])

const upstream = (init: ResponseInit = { status: 200 }) => {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response("ok", init))
  return fetchMock
}

const streamedPost = (chunks: Uint8Array[], headers: HeadersInit = {}) =>
  new Request("https://ntumods.com/ingest/e", {
    method: "POST",
    headers: { "content-type": "text/plain", ...headers },
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk)
        controller.close()
      }
    }),
    duplex: "half"
  } as RequestInit)

afterEach(() => {
  vi.restoreAllMocks()
})

describe("ingest proxy", () => {
  it("rejects a streamed body over the limit without calling upstream", async () => {
    const fetchMock = upstream()
    const chunk = new Uint8Array(5_000_001)
    const res = await invoke(POST, "e", streamedPost([chunk]))
    expect(res.status).toBe(413)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("rejects a cross-site Origin with 403 without calling upstream", async () => {
    const fetchMock = upstream()
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: "{}"
      })
    )
    expect(res.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    "static/../../e",
    "%2e%2e/e",
    "static\\e",
    "static/%2e%2e/e",
    "static/%5c..%5ce",
    "/static/e"
  ])("rejects traversal path %s with 400", async (path) => {
    const fetchMock = upstream()
    const res = await invoke(
      GET,
      path,
      new Request("https://ntumods.com/ingest/e")
    )
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("strips sensitive request headers and cf-* before calling upstream", async () => {
    const fetchMock = upstream()
    const request = new Request("https://ntumods.com/ingest/static/app.js", {
      headers: {
        cookie: "sid=secret",
        authorization: "Bearer secret",
        "x-forwarded-for": "203.0.113.4",
        "x-real-ip": "203.0.113.5",
        "cf-connecting-ip": "203.0.113.9",
        "cf-ipcountry": "SG",
        "user-agent": "test-agent"
      }
    })
    const res = await invoke(GET, "static/app.js", request)
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0]
    const headers = init?.headers as Headers
    for (const name of [
      "cookie",
      "authorization",
      "x-real-ip",
      "cf-connecting-ip",
      "cf-ipcountry"
    ]) {
      expect(headers.get(name)).toBeNull()
    }
    expect(headers.get("x-forwarded-for")).toBe("203.0.113.9")
    expect(headers.get("user-agent")).toBe("test-agent")
  })

  it("rewrites PostHog 3xx Location headers to /ingest and drops external redirects", async () => {
    upstream({
      status: 302,
      headers: {
        location: "https://us-assets.i.posthog.com/static/v2/app.js?v=1"
      }
    })
    const sameHost = await invoke(
      GET,
      "static/app.js",
      new Request("https://ntumods.com/ingest/static/app.js")
    )
    expect(sameHost.status).toBe(302)
    expect(sameHost.headers.get("location")).toBe(
      "/ingest/static/v2/app.js?v=1"
    )

    vi.restoreAllMocks()
    upstream({
      status: 302,
      headers: { location: "https://evil.example/phish" }
    })
    const external = await invoke(
      GET,
      "static/app.js",
      new Request("https://ntumods.com/ingest/static/app.js")
    )
    expect(external.status).toBe(302)
    expect(external.headers.get("location")).toBeNull()
  })

  it("strips set-cookie and credentials from the upstream response", async () => {
    upstream({
      status: 200,
      headers: {
        "set-cookie": "sid=from-upstream",
        "access-control-allow-credentials": "true",
        "x-upstream": "kept"
      }
    })
    const res = await invoke(
      GET,
      "e",
      new Request("https://ntumods.com/ingest/e")
    )
    expect(res.headers.get("set-cookie")).toBeNull()
    expect(res.headers.get("access-control-allow-credentials")).toBeNull()
    expect(res.headers.get("x-upstream")).toBe("kept")
  })

  it("strips content-length and transfer-encoding on POST and uses manual redirects", async () => {
    const fetchMock = upstream()
    const res = await invoke(
      POST,
      "e",
      streamedPost([new TextEncoder().encode("{}")], {
        "content-length": "2",
        "transfer-encoding": "chunked"
      })
    )
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0]
    expect(init?.redirect).toBe("manual")
    const headers = init?.headers as Headers
    expect(headers.get("content-length")).toBeNull()
    expect(headers.get("transfer-encoding")).toBeNull()
  })

  it("answers 504 with no-store when the upstream fetch times out", async () => {
    const timeout = new Error("The operation was aborted due to timeout")
    timeout.name = "TimeoutError"
    vi.spyOn(globalThis, "fetch").mockRejectedValue(timeout)
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        headers: {
          "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1.15",
          "content-type": "text/plain"
        },
        body: "{}"
      })
    )
    expect(res.status).toBe(504)
    expect(res.headers.get("cache-control")).toBe("no-store")
  })

  it("answers 502 with no-store on other upstream network errors", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("fetch failed")
    )
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        headers: {
          "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1.15",
          "content-type": "text/plain"
        },
        body: "{}"
      })
    )
    expect(res.status).toBe(502)
    expect(res.headers.get("cache-control")).toBe("no-store")
  })

  it("answers 400 without calling upstream when the body upload breaks off", async () => {
    const fetchMock = upstream()
    const body = new ReadableStream({
      pull(controller) {
        controller.error(new Error("Network connection lost"))
      }
    })
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        body,
        duplex: "half"
      } as RequestInit)
    )
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("rejects a Chrome POST without Sec-Fetch-Site with 403 without calling upstream", async () => {
    const fetchMock = upstream()
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        headers: {
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "content-type": "text/plain"
        },
        body: "{}"
      })
    )
    expect(res.status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("proxies a Chrome POST that sends a same-origin Sec-Fetch-Site header", async () => {
    const fetchMock = upstream()
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        headers: {
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "sec-fetch-site": "same-origin",
          "content-type": "text/plain"
        },
        body: "{}"
      })
    )
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("proxies a Safari POST without Sec-Fetch-Site", async () => {
    const fetchMock = upstream()
    const res = await invoke(
      POST,
      "e",
      new Request("https://ntumods.com/ingest/e", {
        method: "POST",
        headers: {
          "user-agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
          "content-type": "text/plain"
        },
        body: "{}"
      })
    )
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("caches a valid static asset GET with public Cache-Control", async () => {
    const fetchMock = upstream()
    const res = await invoke(
      GET,
      "static/app.js",
      new Request("https://ntumods.com/ingest/static/app.js")
    )
    expect(res.status).toBe(200)
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://us-assets.i.posthog.com/static/app.js"
    )
    expect(res.headers.get("cache-control")).toMatch(/^public\b/)
  })
})

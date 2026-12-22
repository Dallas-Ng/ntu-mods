import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  bodyTooLarge,
  isCrossSite,
  isJsonContentType,
  rateLimit,
  readBodyLimited,
  readTextLimited
} from "@/lib/server/guard"

const URL_ = "https://ntumods.com/api/test"

const streamed = (chunks: Uint8Array[]) =>
  new Request(URL_, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk)
        controller.close()
      }
    }),
    duplex: "half"
  } as RequestInit)

afterEach(() => {
  delete env.MCP_LIMITER
  vi.restoreAllMocks()
})

describe("bodyTooLarge", () => {
  it("compares the declared content-length against max", () => {
    const request = (length: number) =>
      new Request(URL_, { headers: { "content-length": String(length) } })
    expect(bodyTooLarge(request(10), 10)).toBe(false)
    expect(bodyTooLarge(request(11), 10)).toBe(true)
  })

  it("treats a missing content-length as zero", () => {
    expect(bodyTooLarge(new Request(URL_), 0)).toBe(false)
  })
})

describe("readBodyLimited", () => {
  it("reads a declared body under and exactly at the limit", async () => {
    const request = new Request(URL_, {
      method: "POST",
      headers: { "content-length": "5" },
      body: "hello"
    })
    expect(await readBodyLimited(request, 5)).toEqual(
      new TextEncoder().encode("hello")
    )
  })

  it("returns null for a declared body over the limit", async () => {
    const request = new Request(URL_, {
      method: "POST",
      headers: { "content-length": "11" },
      body: "hello world"
    })
    expect(await readBodyLimited(request, 10)).toBeNull()
  })

  it("returns null for a streamed body over the limit without reading it all", async () => {
    const chunk = new TextEncoder().encode("x".repeat(6))
    expect(await readBodyLimited(streamed([chunk, chunk]), 10)).toBeNull()
  })

  it("cancels the reader as soon as the streamed body passes the limit", async () => {
    const chunk = new TextEncoder().encode("x".repeat(6))
    const read = vi.fn(async () => ({ done: false, value: chunk }))
    const cancel = vi.fn(async () => {})
    const request = {
      body: { getReader: () => ({ read, cancel }) }
    } as unknown as Request
    expect(await readBodyLimited(request, 10)).toBeNull()
    expect(read).toHaveBeenCalledTimes(2)
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it("reads a streamed body under and exactly at the limit", async () => {
    const chunk = new TextEncoder().encode("xxxxx")
    expect(await readBodyLimited(streamed([chunk, chunk]), 10)).toEqual(
      new TextEncoder().encode("xxxxxxxxxx")
    )
    expect(await readBodyLimited(streamed([chunk]), 5)).toEqual(chunk)
  })

  it("returns empty bytes when there is no body", async () => {
    expect(await readBodyLimited(new Request(URL_), 10)).toEqual(
      new Uint8Array(0)
    )
  })
})

describe("readTextLimited", () => {
  it("decodes text under the limit", async () => {
    const request = new Request(URL_, { method: "POST", body: "héllo" })
    expect(await readTextLimited(request, 6)).toBe("héllo")
  })

  it("returns null over the limit", async () => {
    const request = new Request(URL_, { method: "POST", body: "hello" })
    expect(await readTextLimited(request, 4)).toBeNull()
  })
})

describe("isJsonContentType", () => {
  it("accepts application/json with or without parameters", () => {
    expect(
      isJsonContentType(
        new Request(URL_, { headers: { "content-type": "application/json" } })
      )
    ).toBe(true)
    expect(
      isJsonContentType(
        new Request(URL_, {
          headers: { "content-type": "Application/JSON; charset=utf-8" }
        })
      )
    ).toBe(true)
  })

  it("rejects spoofed parameters and missing headers", () => {
    expect(
      isJsonContentType(
        new Request(URL_, {
          headers: { "content-type": "text/plain; x=application/json" }
        })
      )
    ).toBe(false)
    expect(isJsonContentType(new Request(URL_))).toBe(false)
  })
})

describe("isCrossSite", () => {
  it("is false for same-origin requests", () => {
    const request = new Request(URL_, {
      headers: { origin: "https://ntumods.com" }
    })
    expect(isCrossSite(request)).toBe(false)
  })

  it("is true for cross-origin requests", () => {
    const request = new Request(URL_, {
      headers: { origin: "https://evil.example" }
    })
    expect(isCrossSite(request)).toBe(true)
  })

  it("is false when Origin is missing", () => {
    expect(isCrossSite(new Request(URL_))).toBe(false)
  })
})

describe("rateLimit", () => {
  it("allows requests the limiter accepts", async () => {
    env.MCP_LIMITER = { limit: vi.fn(async () => ({ success: true })) }
    expect(await rateLimit("MCP_LIMITER", new Request(URL_))).toBeNull()
  })

  it("returns 429 with Retry-After, nosniff and no-store when limited", async () => {
    env.MCP_LIMITER = { limit: vi.fn(async () => ({ success: false })) }
    const res = await rateLimit("MCP_LIMITER", new Request(URL_))
    expect(res?.status).toBe(429)
    expect(res?.headers.get("retry-after")).toBe("60")
    expect(res?.headers.get("cache-control")).toBe("no-store")
    expect(res?.headers.get("x-content-type-options")).toBe("nosniff")
    expect(res?.headers.get("access-control-allow-origin")).toBeNull()
  })

  it("includes custom headers on 429 when passed", async () => {
    env.MCP_LIMITER = { limit: vi.fn(async () => ({ success: false })) }
    const res = await rateLimit("MCP_LIMITER", new Request(URL_), {
      "Access-Control-Allow-Origin": "*",
      "X-Robots-Tag": "noindex"
    })
    expect(res?.status).toBe(429)
    expect(res?.headers.get("access-control-allow-origin")).toBe("*")
    expect(res?.headers.get("x-robots-tag")).toBe("noindex")
  })

  it("fails open when the binding is missing", async () => {
    expect(await rateLimit("MCP_LIMITER", new Request(URL_))).toBeNull()
  })

  it("keys the limiter by cf-connecting-ip", async () => {
    const limit = vi.fn(async () => ({ success: true }))
    env.MCP_LIMITER = { limit }
    await rateLimit(
      "MCP_LIMITER",
      new Request(URL_, {
        headers: { "cf-connecting-ip": "203.0.113.9" }
      })
    )
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.9" })
  })
})

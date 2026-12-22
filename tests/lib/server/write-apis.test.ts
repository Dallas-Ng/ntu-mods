import { env } from "cloudflare:workers"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("astro:content", () => ({ getCollection: vi.fn(async () => []) }))

import { POST as articleViewsPost } from "@/astro/pages/api/article-views"
import { POST as feedbackPost } from "@/astro/pages/api/feedback"

const streamed = (url: string, chunks: Uint8Array[]) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk)
        controller.close()
      }
    }),
    duplex: "half"
  } as RequestInit)

afterEach(() => {
  delete env.RESEND_KEY
  delete env.FEEDBACK_LIMITER
  delete env.VIEWS_LIMITER
  delete env.PUBLIC_POSTHOG_TOKEN
  vi.restoreAllMocks()
})

describe("streaming body caps", () => {
  it("rejects an oversized streamed body on /api/feedback with 413", async () => {
    const chunk = new TextEncoder().encode("x".repeat(300_000))
    const request = streamed("https://ntumods.com/api/feedback", [chunk, chunk])
    const res = await feedbackPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({
      success: false,
      error: "Request too large"
    })
  })

  it("rejects an oversized streamed body on /api/article-views with 413", async () => {
    const chunk = new TextEncoder().encode("x".repeat(4_096))
    const request = streamed("https://ntumods.com/api/article-views", [
      chunk,
      chunk
    ])
    const res = await articleViewsPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: "Request too large" })
  })
})

describe("content-type enforcement", () => {
  it("rejects a non-JSON Content-Type on /api/feedback with 415", async () => {
    env.RESEND_KEY = "test-key"
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    const request = new Request("https://ntumods.com/api/feedback", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ feedback: "Nice site" })
    })
    const res = await feedbackPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(415)
    expect(await res.json()).toEqual({
      success: false,
      error: "Send application/json."
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("rejects a non-JSON Content-Type on /api/article-views with 415", async () => {
    const request = new Request("https://ntumods.com/api/article-views", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ slug: "a", visitorId: "visitor12345" })
    })
    const res = await articleViewsPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(415)
    expect(await res.json()).toEqual({ error: "Send application/json." })
  })
})

describe("feedback field caps", () => {
  it("truncates author, distinctId and url before sending to Resend", async () => {
    env.RESEND_KEY = "test-key"
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("{}", { status: 200 }))

    const author = "a".repeat(300)
    const distinctId = "d".repeat(300)
    const url = "u".repeat(3_000)
    const request = new Request("https://ntumods.com/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        feedback: "Nice site",
        author,
        distinctId,
        url
      })
    })

    const res = await feedbackPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    const [, init] = fetchSpy.mock.calls[0]
    const sent = JSON.parse(String(init?.body)) as { text: string }
    const lines = sent.text.split("\n")
    expect(lines[0]).toBe(`From: ${"a".repeat(200)}`)
    expect(lines[1]).toBe(`PostHog distinct_id: ${"d".repeat(128)}`)
    expect(lines[2]).toBe(`Page: ${"u".repeat(2_000)}`)
  })

  it("returns 502 JSON when Resend fetch fails", async () => {
    env.RESEND_KEY = "test-key"
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("network down")
    )
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})

    const request = new Request("https://ntumods.com/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ feedback: "Nice site" })
    })
    const res = await feedbackPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({
      success: false,
      error: "Failed to send feedback"
    })
    expect(errorSpy).toHaveBeenCalled()
  })

  it("returns consistent { success: false } shape with no-store on 429", async () => {
    env.FEEDBACK_LIMITER = { limit: vi.fn(async () => ({ success: false })) }
    const request = new Request("https://ntumods.com/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ feedback: "Nice site" })
    })
    const res = await feedbackPost({
      request,
      url: new URL(request.url)
    } as never)
    expect(res.status).toBe(429)
    expect(res.headers.get("retry-after")).toBe("60")
    expect(res.headers.get("cache-control")).toBe("no-store")
    expect(await res.json()).toEqual({
      success: false,
      error: "Rate limit exceeded. Retry in a minute."
    })
  })
})

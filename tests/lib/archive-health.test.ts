import { describe, expect, it, vi } from "vitest"

import { checkArchiveHealth } from "@/astro/pages/api/archive-health"

const EXPECTED = "2025_2"
const SAMPLE_PATH = "/mods/SC1003/2022/2"
const CSS_HREF = "/_astro/app.abc12345.css"

const manifest = {
  commit: "abc1234",
  builtAt: "2025-01-01T00:00:00.000Z",
  latestSemester: EXPECTED,
  offeringCount: 10,
  samplePath: SAMPLE_PATH,
  cssHref: CSS_HREF
}

function makeArchive(
  routes: Record<string, () => Response | Promise<Response>>
) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    const handler = routes[new URL(url).pathname]
    return handler ? handler() : new Response("not found", { status: 404 })
  })
  return {
    archive: { fetch } as NonNullable<WorkerEnv["ARCHIVE"]>,
    fetch
  }
}

function healthyRoutes(overrides: Record<string, () => Response> = {}) {
  return {
    "/_archive-manifest.json": () => Response.json(manifest),
    [SAMPLE_PATH]: () => new Response("<html></html>", { status: 200 }),
    [`${SAMPLE_PATH}.md`]: () =>
      new Response("# module", {
        status: 200,
        headers: { "Content-Type": "text/markdown; charset=utf-8" }
      }),
    [CSS_HREF]: () => new Response("body{}", { status: 200 }),
    ...overrides
  }
}

describe("checkArchiveHealth", () => {
  it("returns 200 when manifest and all probes are healthy", async () => {
    const { archive } = makeArchive(healthyRoutes())
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(true)
    expect(health.status).toBe(200)
    expect(health.issues).toEqual([])
    expect(health.main).toEqual({ latestSemester: EXPECTED })
    expect(health.archive).toEqual(manifest)
    expect(health.probes.html?.ok).toBe(true)
    expect(health.probes.markdown?.ok).toBe(true)
    expect(health.probes.css?.ok).toBe(true)
  })

  it("returns 503 when the ARCHIVE binding is missing", async () => {
    const health = await checkArchiveHealth(undefined, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    expect(health.issues).toContain("ARCHIVE service binding is not configured")
  })

  it("returns 503 when the manifest returns 404", async () => {
    const { archive } = makeArchive({
      "/_archive-manifest.json": () => new Response("nope", { status: 404 })
    })
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    expect(health.issues.some((issue) => issue.includes("manifest"))).toBe(true)
  })

  it("returns 503 on a latest semester mismatch", async () => {
    const { archive } = makeArchive(
      healthyRoutes({
        "/_archive-manifest.json": () =>
          Response.json({ ...manifest, latestSemester: "2024_1" })
      })
    )
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    expect(
      health.issues.some((issue) => issue.startsWith("semester_mismatch:"))
    ).toBe(true)
  })

  it("returns 503 when the CSS asset probe fails", async () => {
    const { archive } = makeArchive(
      healthyRoutes({
        [CSS_HREF]: () => new Response("missing", { status: 404 })
      })
    )
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    expect(health.probes.css?.ok).toBe(false)
    expect(health.issues.length).toBeGreaterThan(0)
  })

  it("returns 503 when the Markdown probe is missing or not Markdown", async () => {
    const { archive } = makeArchive(
      healthyRoutes({
        [`${SAMPLE_PATH}.md`]: () =>
          new Response("not markdown", {
            status: 200,
            headers: { "Content-Type": "text/html" }
          })
      })
    )
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    expect(health.probes.markdown?.ok).toBe(false)
    expect(health.issues.length).toBeGreaterThan(0)
  })

  it("redacts raw fetch errors from issues", async () => {
    const secret = "internal-secret-stack-trace"
    const { archive } = makeArchive({
      "/_archive-manifest.json": () => {
        throw new Error(secret)
      }
    })
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    const issues = health.issues.join(" ")
    expect(issues).toContain("archive fetch failed")
    expect(issues).not.toContain(secret)
  })

  it("rejects non-relative samplePath and cssHref", async () => {
    const { archive, fetch } = makeArchive(
      healthyRoutes({
        "/_archive-manifest.json": () =>
          Response.json({
            ...manifest,
            samplePath: "https://evil.example/x",
            cssHref: "//evil.example/app.css"
          })
      })
    )
    const health = await checkArchiveHealth(archive, EXPECTED)

    expect(health.ok).toBe(false)
    expect(health.status).toBe(503)
    expect(
      health.issues.some(
        (issue) =>
          issue.startsWith("html_probe:") &&
          issue.includes("not a relative path")
      )
    ).toBe(true)
    expect(
      health.issues.some(
        (issue) =>
          issue.startsWith("css_probe:") &&
          issue.includes("not a relative path")
      )
    ).toBe(true)
    const requested = fetch.mock.calls.map(([input]) =>
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url
    )
    expect(requested.some((url) => url.includes("evil.example"))).toBe(false)
  })
})

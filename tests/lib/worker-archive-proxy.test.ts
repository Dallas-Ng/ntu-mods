import { describe, expect, it, vi } from "vitest"

vi.mock("@astrojs/cloudflare/entrypoints/server", () => ({
  default: { fetch: vi.fn() }
}))
vi.mock("@/lib/server/vacancy/sweep", () => ({
  runVacancySweep: vi.fn()
}))

import { shouldProxyToArchive } from "@/worker"

describe("shouldProxyToArchive", () => {
  it("proxies uppercase historical offering HTML, Markdown, and Special Term", () => {
    expect(shouldProxyToArchive("GET", "/mods/SC1003/2022/2")).toBe(true)
    expect(shouldProxyToArchive("GET", "/mods/SC1003/2022/2.md")).toBe(true)
    expect(shouldProxyToArchive("GET", "/mods/SC1003/2022/S")).toBe(true)
  })

  it("proxies ASTRO assets and HEAD requests", () => {
    expect(shouldProxyToArchive("GET", "/_astro/app.abc12345.css")).toBe(true)
    expect(shouldProxyToArchive("HEAD", "/_astro/app.abc12345.css")).toBe(true)
    expect(shouldProxyToArchive("HEAD", "/mods/SC1003/2022/2")).toBe(true)
  })

  it("ignores lowercase codes, module pages, non-GET methods, trailing slashes, and API routes", () => {
    expect(shouldProxyToArchive("GET", "/mods/sc1003/2022/2")).toBe(false)
    expect(shouldProxyToArchive("GET", "/mods/SC1003")).toBe(false)
    expect(shouldProxyToArchive("GET", "/mods/SC1003.md")).toBe(false)
    expect(shouldProxyToArchive("POST", "/mods/SC1003/2022/2")).toBe(false)
    expect(shouldProxyToArchive("POST", "/_astro/app.abc12345.css")).toBe(false)
    expect(shouldProxyToArchive("GET", "/mods/SC1003/2022/2/")).toBe(false)
    expect(shouldProxyToArchive("GET", "/api/modules")).toBe(false)
  })
})

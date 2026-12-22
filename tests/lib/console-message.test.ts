import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { siteConfig } from "@/config/site"
import { DEV_LINKS } from "@/lib/developers/pages"

const INTERNAL_PATHS = [
  "/developers",
  "/developers/quickstart",
  "/developers/api",
  "/developers/mcp"
]

const load = async () => {
  vi.resetModules()
  return import("@/astro/lib/console-message")
}

describe("console message", () => {
  let log: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    log = vi.spyOn(console, "log").mockImplementation(() => {})
    vi.stubGlobal("location", { origin: "https://example.test" })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("links to pages in the developer nav and the repository", async () => {
    const { CONSOLE_LINKS } = await load()
    const navHrefs = new Set(DEV_LINKS.map(({ href }) => href))
    const internalPaths = CONSOLE_LINKS.flatMap((link) =>
      "path" in link ? [link.path] : []
    )

    expect(internalPaths).toEqual(INTERNAL_PATHS)
    for (const href of internalPaths) expect(navHrefs.has(href)).toBe(true)

    const repo = CONSOLE_LINKS.find((link) => link.label === "Source code")
    expect(repo && "url" in repo ? repo.url : undefined).toBe(
      siteConfig.links.repo
    )
  })

  it("logs one styled message containing every absolute link", async () => {
    await load()

    expect(log).toHaveBeenCalledTimes(1)
    const [format, headingStyle, resetStyle] = log.mock.calls[0]
    expect(format).toContain("%cNTUMods%c")
    expect(format).toContain("Build with NTU course data")
    for (const path of INTERNAL_PATHS) {
      expect(format).toContain(`https://example.test${path}`)
    }
    expect(format).toContain(siteConfig.links.repo)
    expect(headingStyle).toContain("background: #facc15")
    expect(headingStyle).toContain("color: #000000")
    expect(resetStyle).toBe("")
  })
})

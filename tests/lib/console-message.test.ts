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
    vi.stubGlobal("window", {})
    vi.stubGlobal("location", { origin: "https://example.test" })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("links to pages in the developer nav and the repository", async () => {
    const { CONSOLE_LINKS, CONTRIBUTE_PATH } = await load()
    const navHrefs = new Set(DEV_LINKS.map(({ href }) => href))
    const internalPaths = CONSOLE_LINKS.flatMap((link) =>
      "path" in link ? [link.path] : []
    )

    expect(internalPaths).toEqual(INTERNAL_PATHS)
    for (const href of internalPaths) expect(navHrefs.has(href)).toBe(true)
    expect(navHrefs.has(CONTRIBUTE_PATH)).toBe(true)

    const repo = CONSOLE_LINKS.find((link) => link.label === "GitHub")
    expect(repo && "url" in repo ? repo.url : undefined).toBe(
      siteConfig.links.repo
    )
  })

  it("shows every order message once before repeating", async () => {
    vi.doMock("@/astro/lib/console-takeaway", () => ({
      serveTakeaway: vi.fn()
    }))
    const { ORDER_STEPS } = await load()
    const shown = ORDER_STEPS.map(() => window.takeaway?.())
    expect(new Set(shown)).toEqual(new Set(ORDER_STEPS.map(([first]) => first)))
    vi.doUnmock("@/astro/lib/console-takeaway")
  })

  it("logs one styled message containing every absolute link", async () => {
    const { CONTRIBUTE_PATH } = await load()

    expect(log).toHaveBeenCalledTimes(1)
    const [format, ...styles] = log.mock.calls[0] as string[]
    expect(format).toContain("%cNTUMods%c")
    expect(format).toContain("Build with NTU course data")
    for (const path of INTERNAL_PATHS) {
      expect(format).toContain(`https://example.test${path}`)
    }
    expect(format).toContain(siteConfig.links.repo)
    expect(format).toContain(`https://example.test${CONTRIBUTE_PATH}`)
    expect(format).toContain("Type takeaway()")
    expect(window.takeaway).toBeTypeOf("function")
    // Every format specifier is a %c with its own style argument.
    expect(format.match(/%./g)).toEqual(styles.map(() => "%c"))
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { siteConfig } from "@/config/site"
import { DEV_LINKS } from "@/lib/developers/pages"
import { PUBLIC_SURFACES } from "@/lib/developers/surfaces"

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

  it("suggests a request the API docs also use as an example", async () => {
    const { TRY_PATH } = await load()
    const examples = PUBLIC_SURFACES.map(
      (surface) => surface.aiCatalog?.examplePath
    )
    expect(examples).toContain(TRY_PATH)
  })

  it("logs one styled message containing every absolute link", async () => {
    const { CONTRIBUTE_PATH, TRY_PATH } = await load()

    expect(log).toHaveBeenCalledTimes(1)
    const [format, ...styles] = log.mock.calls[0] as string[]
    expect(format).toContain("%cNTUMods%c")
    expect(format).toContain("Build with NTU course data")
    for (const path of INTERNAL_PATHS) {
      expect(format).toContain(`https://example.test${path}`)
    }
    expect(format).toContain(siteConfig.links.repo)
    expect(format).toContain(`https://example.test${CONTRIBUTE_PATH}`)
    expect(format).toContain(`await (await fetch("${TRY_PATH}")).json()`)
    // Every format specifier is a %c with its own style argument.
    expect(format.match(/%./g)).toEqual(styles.map(() => "%c"))
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { siteConfig } from "@/config/site"
import { DEV_LINKS } from "@/lib/developers/pages"

const { serveTakeaway } = vi.hoisted(() => ({ serveTakeaway: vi.fn() }))
vi.mock("@/astro/lib/console-takeaway", () => ({ serveTakeaway }))

describe("console message", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    vi.stubGlobal("window", {})
    vi.stubGlobal("location", { origin: "https://example.test" })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("links to real developer pages and returns a line from takeaway()", async () => {
    const { CONSOLE_LINKS, CONTRIBUTE_PATH } =
      await import("@/astro/lib/console-message")
    const known = [...DEV_LINKS.map(({ href }) => href), siteConfig.links.repo]
    const links = CONSOLE_LINKS.map((link) =>
      "path" in link ? link.path : link.url
    )
    expect(known).toEqual(expect.arrayContaining([...links, CONTRIBUTE_PATH]))

    // Anything else would print "undefined" in the console.
    expect(window.takeaway?.("SC1003")).toBe("Order received!")
    await vi.waitFor(() => expect(serveTakeaway).toHaveBeenCalledWith("SC1003"))
  })
})

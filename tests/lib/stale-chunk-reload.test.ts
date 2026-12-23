import { readFileSync } from "node:fs"

import { describe, expect, it, vi } from "vitest"

// The component is one inline script, so run its source against fakes.
const source = readFileSync(
  "src/astro/components/StaleChunkReload.astro",
  "utf8"
)
const script = /<script is:inline>([\s\S]*)<\/script>/.exec(source)?.[1] ?? ""

const STALE = new TypeError(
  "Failed to fetch dynamically imported module: https://ntumods.com/_astro/old.js"
)

function open(liveHtml: string) {
  const target = new EventTarget()
  const stored = new Map<string, string>()
  const reload = vi.fn()
  const fetchPage = vi.fn(async () => new Response(liveHtml))
  new Function(
    "window",
    "document",
    "location",
    "sessionStorage",
    "fetch",
    script
  )(
    target,
    { documentElement: { outerHTML: '<script src="/_astro/old.js">' } },
    { href: "https://ntumods.com/", reload },
    {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value)
    },
    fetchPage
  )
  const hydrationError = (error: unknown) =>
    target.dispatchEvent(
      new CustomEvent("astro:hydration-error", { detail: { error } })
    )
  return { fetchPage, hydrationError, reload }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("StaleChunkReload", () => {
  it("reloads once when an island's file is gone and a newer build is live", async () => {
    const tab = open('<script src="/_astro/new.js">')
    tab.hydrationError(STALE)
    await settle()
    expect(tab.reload).toHaveBeenCalledOnce()
    tab.hydrationError(STALE)
    await settle()
    expect(tab.reload).toHaveBeenCalledOnce()
  })

  it("does not reload when the same build is still live", async () => {
    const tab = open('<script src="/_astro/old.js">')
    tab.hydrationError(STALE)
    await settle()
    expect(tab.fetchPage).toHaveBeenCalledOnce()
    expect(tab.reload).not.toHaveBeenCalled()
  })

  it("ignores hydration errors that are not a missing file", async () => {
    const tab = open('<script src="/_astro/new.js">')
    tab.hydrationError(new Error("render failed"))
    await settle()
    expect(tab.fetchPage).not.toHaveBeenCalled()
  })
})

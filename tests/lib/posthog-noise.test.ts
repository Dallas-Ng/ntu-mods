import { describe, expect, it, vi } from "vitest"

import { enrichPageView, isNoise } from "@/astro/lib/posthog-client-init"

const exception = (
  value: string,
  frames: { filename?: unknown }[] = [],
  extraProperties: Record<string, unknown> = {},
  type = "Error"
): { event: string; properties: Record<string, unknown> } => ({
  event: "$exception",
  properties: {
    ...extraProperties,
    $exception_list: [
      {
        type,
        value,
        ...(frames.length > 0 ? { stacktrace: { frames } } : {})
      }
    ]
  }
})

describe("PostHog before_send filter", () => {
  it("drops a promise rejected with a DOM event (#344)", () => {
    expect(
      isNoise(
        exception("CustomEvent captured as exception with keys: isTrusted")
      )
    ).toBe(true)
  })

  it("drops a promise rejected with a bare object (#343)", () => {
    expect(
      isNoise(
        exception(
          "Object captured as exception with keys: [object has no keys]"
        )
      )
    ).toBe(true)
  })

  it("keeps a non-Error value that still has a stack", () => {
    expect(
      isNoise(
        exception("Object captured as exception with keys: reason", [
          { filename: "https://ntumods.com/_astro/index-abc123.js" }
        ])
      )
    ).toBe(false)
  })

  it("keeps real errors", () => {
    expect(
      isNoise(
        exception("Cannot read properties of undefined", [
          { filename: "https://ntumods.com/_astro/index-abc123.js" }
        ])
      )
    ).toBe(false)
  })

  it("drops errors thrown by injected scripts", () => {
    expect(
      isNoise(
        exception("Cannot redefine property: ethereum", [
          { filename: "https://ntumods.com/_astro/index-abc123.js" }
        ])
      )
    ).toBe(true)
  })

  it("leaves non-exception events alone", () => {
    const event = exception(
      "Object captured as exception with keys: [object has no keys]"
    )
    expect(isNoise({ ...event, event: "$pageview" })).toBe(false)
  })

  it("drops Google Search App iOS injected stack overflow (#380)", () => {
    expect(
      isNoise(
        exception(
          "Maximum call stack size exceeded.",
          [
            { filename: "https://ntumods.com/mods" },
            { filename: "https://ntumods.com/mods" }
          ],
          { $browser: "Google Search App", $os: "iOS" }
        )
      )
    ).toBe(true)
  })

  it("drops Chrome iOS injected stack overflow (#325), even with desktop UA", () => {
    expect(
      isNoise(
        exception(
          "Maximum call stack size exceeded.",
          [{ filename: "https://ntumods.com/timetable" }],
          { $browser: "Chrome iOS", $os: "Mac OS X" }
        )
      )
    ).toBe(true)
  })

  it("drops other iOS WKWebView injected stack overflows with native frames", () => {
    expect(
      isNoise(
        exception(
          "Maximum call stack size exceeded.",
          [
            { filename: "https://ntumods.com/mods" },
            { filename: "[native code]" }
          ],
          { $browser: "Mobile Safari", $os: "iOS" }
        )
      )
    ).toBe(true)
  })

  it("keeps real iOS stack overflows that include a bundle frame", () => {
    expect(
      isNoise(
        exception(
          "Maximum call stack size exceeded.",
          [
            { filename: "https://ntumods.com/mods" },
            { filename: "https://ntumods.com/_astro/mods-page.abc123.js" }
          ],
          { $browser: "Google Search App", $os: "iOS" }
        )
      )
    ).toBe(false)
  })

  it("keeps iOS stack overflows with no named frames", () => {
    expect(
      isNoise(
        exception(
          "Maximum call stack size exceeded.",
          [{ filename: "<anonymous>" }, { filename: "[native code]" }],
          { $browser: "Google Search App", $os: "iOS" }
        )
      )
    ).toBe(false)
  })

  it("keeps desktop stack overflows with page URL frames", () => {
    expect(
      isNoise(
        exception(
          "Maximum call stack size exceeded.",
          [{ filename: "https://ntumods.com/mods" }],
          { $browser: "Chrome", $os: "Mac OS X" }
        )
      )
    ).toBe(false)
  })

  it("keeps iOS exception events with an empty exception list", () => {
    expect(
      isNoise({
        event: "$exception",
        properties: { $os: "iOS", $browser: "Chrome iOS", $exception_list: [] }
      })
    ).toBe(false)
  })

  it("drops PostHog SDK request timeouts (#412)", () => {
    expect(
      isNoise(
        exception("PostHog request timed out after 10000ms", [], {}, "Error")
      )
    ).toBe(true)
    expect(
      isNoise(
        exception(
          "PostHog request timed out after 10000ms",
          [],
          {},
          "AbortError"
        )
      )
    ).toBe(true)
  })

  it("drops browser-aborted requests (#434)", () => {
    expect(isNoise(exception("", [], {}, "AbortError"))).toBe(true)
    expect(
      isNoise(exception("The user aborted a request.", [], {}, "Error"))
    ).toBe(true)
    expect(
      isNoise(exception("signal is aborted without reason", [], {}, "Error"))
    ).toBe(true)
  })

  it("drops transient browser fetch failures (#413)", () => {
    expect(isNoise(exception("Failed to fetch", [], {}, "TypeError"))).toBe(
      true
    )
    expect(isNoise(exception("Load failed", [], {}, "TypeError"))).toBe(true)
    expect(
      isNoise(
        exception(
          "NetworkError when attempting to fetch resource.",
          [],
          {},
          "TypeError"
        )
      )
    ).toBe(true)
  })

  it("keeps real TypeErrors and DOMExceptions", () => {
    expect(
      isNoise(
        exception(
          "Cannot read properties of undefined (reading 'x')",
          [{ filename: "https://ntumods.com/_astro/index-abc123.js" }],
          {},
          "TypeError"
        )
      )
    ).toBe(false)
    expect(
      isNoise(
        exception(
          "QuotaExceededError: The quota has been exceeded.",
          [{ filename: "https://ntumods.com/_astro/index-abc123.js" }],
          {},
          "QuotaExceededError"
        )
      )
    ).toBe(false)
  })
})

describe("enrichPageView", () => {
  it("derives module route properties from /mods/<CODE>", () => {
    const event = enrichPageView({ event: "$pageview" }, "/mods/sc1003")
    expect(event.properties).toEqual({
      page_type: "module",
      module_code: "SC1003"
    })
    expect(enrichPageView({ event: "$pageview" }, "/mods").properties).toEqual(
      {}
    )
  })

  it("derives article, map and shared timetable route properties", () => {
    expect(
      enrichPageView({ event: "$pageview" }, "/articles/hello-world").properties
    ).toEqual({ page_type: "article", article_slug: "hello-world" })
    expect(enrichPageView({ event: "$pageview" }, "/map").properties).toEqual({
      page_type: "map"
    })
    expect(
      enrichPageView({ event: "$pageview" }, "/timetable/share").properties
    ).toEqual({ page_type: "shared_timetable" })
  })

  it("keeps properties already set on the event", () => {
    const event = enrichPageView(
      {
        event: "$pageview",
        properties: { page_type: "custom", module_code: "AB0001", a: 1 }
      },
      "/mods/SC1003"
    )
    expect(event.properties).toEqual({
      page_type: "custom",
      module_code: "AB0001",
      a: 1
    })
  })

  it("does not touch non-pageview events", () => {
    expect(
      enrichPageView(
        { event: "module_added", properties: { module_code: "SC1003" } },
        "/mods/SC1003"
      ).properties
    ).toEqual({ module_code: "SC1003" })
  })

  it("merges setPageViewProperties into $pageview properties", async () => {
    vi.resetModules()
    const { setPageViewProperties } = await import("@/lib/analytics")
    const { enrichPageView: enrich } =
      await import("@/astro/lib/posthog-client-init")
    setPageViewProperties({ page_type: "module", module_code: "SC1003" })
    const event = enrich(
      { event: "$pageview", properties: { $current_url: "/mods/SC1003" } },
      "/mods/SC1003"
    )
    expect(event.properties).toEqual({
      page_type: "module",
      module_code: "SC1003",
      $current_url: "/mods/SC1003"
    })
  })
})

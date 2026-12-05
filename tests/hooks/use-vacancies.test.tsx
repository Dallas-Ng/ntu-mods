// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/analytics", () => ({ reportError: vi.fn() }))

const FEED = {
  semester: "2026_2",
  courses: { SC2207: { at: 1, indexes: { "10310": [5, 0] } } }
}

const ok = () =>
  Promise.resolve(new Response(JSON.stringify(FEED), { status: 200 }))

// Fresh module state per test: the store is module-level by design.
const load = async () => {
  vi.resetModules()
  const React = await import("react")
  const { createRoot } = await import("react-dom/client")
  const { renderToString } = await import("react-dom/server")
  const hook = await import("@/hooks/use-vacancies")

  const seen: unknown[] = []
  const Probe = ({ enabled = true }: { enabled?: boolean }) => {
    seen.push(hook.useCourseVacancies("SC2207", "2026_2", enabled))
    return null
  }
  const mount = async (enabled = true) => {
    const root = createRoot(document.createElement("div"))
    await React.act(async () => {
      root.render(React.createElement(Probe, { enabled }))
    })
    return root
  }
  return { React, hook, seen, mount, Probe, renderToString }
}

describe("useCourseVacancies", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("shares one request across every mounted component", async () => {
    const fetchMock = vi.fn(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { mount, seen } = await load()

    await mount()
    await mount()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(seen.at(-1)).toEqual(FEED.courses.SC2207)
  })

  it("does not fetch when disabled", async () => {
    const fetchMock = vi.fn(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { mount, seen } = await load()

    await mount(false)

    expect(fetchMock).not.toHaveBeenCalled()
    expect(seen.every((value) => value === null)).toBe(true)
  })

  it("retries on the next mount after a failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockImplementation(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { mount, seen } = await load()

    await mount()
    expect(seen.at(-1)).toBeNull()
    await mount()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(seen.at(-1)).toEqual(FEED.courses.SC2207)
  })

  it("renders nothing on the server even once the feed has loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(ok))
    const { React, mount, seen, Probe, renderToString } = await load()

    await mount()
    seen.length = 0
    renderToString(React.createElement(Probe))

    expect(seen).toEqual([null])
  })
})

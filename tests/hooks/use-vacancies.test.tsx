// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/analytics", () => ({ reportError: vi.fn() }))

const FEED = {
  semester: "2026_2",
  mode: "registration",
  intervalMinutes: 10,
  courses: { SC2207: { at: 1, indexes: { "10310": [5, 0] } } }
}

const feedWith = (intervalMinutes: number, mode: string) => ({
  ...FEED,
  mode,
  intervalMinutes
})

const feedResponse =
  (feed: unknown = FEED) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(feed), { status: 200 }))

const ok = feedResponse()

let cleanup: (() => Promise<void>) | null = null
let hiddenDescriptor: PropertyDescriptor | undefined

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => hidden
  })
  document.dispatchEvent(new Event("visibilitychange"))
}

// Fresh module state per test: the store is module-level by design.
const load = async () => {
  vi.resetModules()
  const React = await import("react")
  const { createRoot } = await import("react-dom/client")
  const { renderToString } = await import("react-dom/server")
  const hook = await import("@/hooks/use-vacancies")

  const seen: unknown[] = []
  const roots: Array<{ unmount: () => void }> = []
  const Probe = ({ enabled = true }: { enabled?: boolean }) => {
    seen.push(hook.useCourseVacancies("SC2207", "2026_2", enabled))
    return null
  }
  const mount = async (enabled = true) => {
    const root = createRoot(document.createElement("div"))
    roots.push(root)
    await React.act(async () => {
      root.render(React.createElement(Probe, { enabled }))
    })
    return root
  }
  const unmountAll = async () => {
    const mounted = roots.splice(0)
    for (const root of mounted) {
      await React.act(async () => {
        root.unmount()
      })
    }
  }
  cleanup = unmountAll
  return { React, hook, seen, mount, unmountAll, Probe, renderToString }
}

describe("useCourseVacancies", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    hiddenDescriptor = Object.getOwnPropertyDescriptor(document, "hidden")
  })

  afterEach(async () => {
    await cleanup?.()
    cleanup = null
    vi.useRealTimers()
    if (hiddenDescriptor)
      Object.defineProperty(document, "hidden", hiddenDescriptor)
    else Reflect.deleteProperty(document, "hidden")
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

  it("refetches every 10 minutes in registration, with one shared timer", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount } = await load()

    await mount()
    await mount()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000 - 1)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("refetches every 60 minutes in term", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(feedResponse(feedWith(60, "term")))
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount } = await load()

    await mount()
    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(59 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("checks hourly when the sweep is off (intervalMinutes 0)", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(feedResponse(feedWith(0, "off")))
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount } = await load()

    await mount()
    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(59 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("retries hourly after a failed first request, without a remount", async () => {
    vi.useFakeTimers()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockImplementation(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount, seen } = await load()

    await mount()
    expect(seen.at(-1)).toBeNull()
    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(seen.at(-1)).toEqual(FEED.courses.SC2207)
  })

  it("pauses while hidden and catches up when visible", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount } = await load()

    await mount()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      setHidden(true)
      await vi.advanceTimersByTimeAsync(35 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      setHidden(false)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("resumes the timer without a catch-up when hidden for less than the interval", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount } = await load()

    await mount()
    await React.act(async () => {
      setHidden(true)
      await vi.advanceTimersByTimeAsync(4 * 60_000)
      setHidden(false)
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(6 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("stops refetching when the last subscriber unmounts", async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(ok)
    vi.stubGlobal("fetch", fetchMock)
    const { React, mount, unmountAll } = await load()

    await mount()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await unmountAll()
    await React.act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60_000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

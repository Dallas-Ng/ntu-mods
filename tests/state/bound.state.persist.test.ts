// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type BoundStateModule = typeof import("@/state/bound.state")

const memoryStorage = () => {
  const entries = new Map<string, string>()
  const writes: Array<{ name: string; value: string }> = []
  return {
    entries,
    writes,
    api: {
      getItem: (name: string) => entries.get(name) ?? null,
      setItem: (name: string, value: string) => {
        entries.set(name, value)
        writes.push({ name, value })
      },
      removeItem: (name: string) => {
        entries.delete(name)
      }
    }
  }
}

let bound: BoundStateModule
let local: ReturnType<typeof memoryStorage>

beforeEach(async () => {
  vi.useFakeTimers()
  local = memoryStorage()
  vi.stubGlobal("localStorage", local.api)
  vi.resetModules()
  bound = await import("@/state/bound.state")
  // The store hydrates and queues its own write on import; the tests below
  // assert on writes they make themselves, so start from a clean slate.
  vi.clearAllTimers()
  local.writes.length = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: "visible"
  })
})

describe("createCoalescingStorage", () => {
  it("writes only the latest value, once, after the delay", () => {
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "one")
    storage.setItem("ntu-mods", "two")
    storage.setItem("ntu-mods", "three")

    expect(local.writes).toEqual([])
    vi.advanceTimersByTime(249)
    expect(local.writes).toEqual([])
    vi.advanceTimersByTime(1)
    expect(local.writes).toEqual([{ name: "ntu-mods", value: "three" }])
  })

  it("reads back a pending write before it reaches localStorage", () => {
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "pending")
    expect(storage.getItem("ntu-mods")).toBe("pending")

    vi.runAllTimers()
    expect(local.entries.get("ntu-mods")).toBe("pending")
    expect(storage.getItem("ntu-mods")).toBe("pending")
  })

  it("cancels the pending write on removeItem", () => {
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "pending")
    storage.removeItem("ntu-mods")
    vi.runAllTimers()

    expect(local.writes).toEqual([])
    expect(local.entries.has("ntu-mods")).toBe(false)
    expect(storage.getItem("ntu-mods")).toBeNull()
  })

  it("skips a write that matches what storage already holds", () => {
    local.entries.set("ntu-mods", "saved")
    const storage = bound.createCoalescingStorage()

    expect(storage.getItem("ntu-mods")).toBe("saved")
    storage.setItem("ntu-mods", "saved")
    vi.runAllTimers()
    expect(local.writes).toEqual([])

    // Another tab saved meanwhile; the echo must not overwrite it.
    local.entries.set("ntu-mods", "newer")
    storage.setItem("ntu-mods", "saved")
    vi.runAllTimers()
    expect(local.entries.get("ntu-mods")).toBe("newer")

    storage.setItem("ntu-mods", "changed")
    vi.runAllTimers()
    expect(local.writes).toEqual([{ name: "ntu-mods", value: "changed" }])
  })

  it("flushes when the page is hidden", () => {
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "pending")
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden"
    })
    document.dispatchEvent(new Event("visibilitychange"))

    expect(local.entries.get("ntu-mods")).toBe("pending")
  })

  it("keeps waiting while the page is still visible", () => {
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "pending")
    document.dispatchEvent(new Event("visibilitychange"))

    expect(local.entries.has("ntu-mods")).toBe(false)
  })

  it("flushes on pagehide", () => {
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "pending")
    window.dispatchEvent(new Event("pagehide"))

    expect(local.entries.get("ntu-mods")).toBe("pending")
  })

  it("stays silent when localStorage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => {
        throw new Error("blocked")
      },
      removeItem: () => {
        throw new Error("blocked")
      }
    })
    const storage = bound.createCoalescingStorage()

    expect(() => storage.setItem("ntu-mods", "pending")).not.toThrow()
    expect(() => vi.runAllTimers()).not.toThrow()
    expect(storage.getItem("ntu-mods")).toBeNull()
    expect(() => storage.removeItem("ntu-mods")).not.toThrow()
  })

  it("does nothing without a window", () => {
    vi.stubGlobal("window", undefined)
    const storage = bound.createCoalescingStorage()

    storage.setItem("ntu-mods", "pending")

    expect(vi.getTimerCount()).toBe(0)
    expect(storage.getItem("ntu-mods")).toBeNull()
  })
})

describe("persisted store", () => {
  it("still stores the full state as { state, version } under ntu-mods", () => {
    bound.useBoundState.setState({ favouriteModules: ["MH1810"] })
    vi.runAllTimers()

    const raw = local.entries.get("ntu-mods")
    expect(raw).toBeDefined()
    const stored = JSON.parse(raw as string)
    expect(stored.version).toBe(5)
    expect(Object.keys(stored).sort()).toEqual(["state", "version"])
    expect(stored.state.favouriteModules).toEqual(["MH1810"])
    // No partialize: slices outside the one that changed are still saved.
    expect(stored.state.settings).toBeDefined()
    expect(stored.state.timetables).toBeDefined()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { observeWebVitals, type WebVitalsReport } from "@/astro/lib/web-vitals"

type FakeObserver = {
  type: string
  callback: PerformanceObserverCallback
}

let observers: FakeObserver[] = []
let windowListeners: Map<string, (event?: unknown) => void>
let documentListeners: Map<string, (event?: unknown) => void>
let navigationTiming: { responseStart?: number } | undefined

class FakePerformanceObserver {
  static supportedEntryTypes = [
    "largest-contentful-paint",
    "layout-shift",
    "event",
    "paint"
  ]
  private entry: FakeObserver

  constructor(callback: PerformanceObserverCallback) {
    this.entry = { type: "", callback }
    observers.push(this.entry)
  }

  observe(options: PerformanceObserverInit & { type?: string }) {
    this.entry.type = options.type ?? ""
  }

  disconnect() {}
}

const emit = (type: string, entries: unknown[]) => {
  for (const observer of observers) {
    if (observer.type !== type) continue
    observer.callback(
      { getEntries: () => entries } as unknown as PerformanceObserverEntryList,
      {} as PerformanceObserver
    )
  }
}

const flush = () => {
  windowListeners.get("pagehide")?.()
}

describe("observeWebVitals", () => {
  beforeEach(() => {
    observers = []
    windowListeners = new Map()
    documentListeners = new Map()
    navigationTiming = undefined
    vi.stubGlobal("PerformanceObserver", FakePerformanceObserver)
    vi.stubGlobal("location", { pathname: "/mods/CZ1001" })
    vi.stubGlobal("performance", {
      getEntriesByType: (type: string) =>
        type === "navigation" && navigationTiming ? [navigationTiming] : []
    })
    vi.stubGlobal("window", {
      addEventListener: (type: string, fn: (event?: unknown) => void) => {
        windowListeners.set(type, fn)
      },
      removeEventListener: (type: string) => {
        windowListeners.delete(type)
      }
    })
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: (type: string, fn: (event?: unknown) => void) => {
        documentListeners.set(type, fn)
      },
      removeEventListener: (type: string) => {
        documentListeners.delete(type)
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("flushes one combined payload for all recorded metrics", () => {
    navigationTiming = { responseStart: 120 }
    const reports: WebVitalsReport[] = []
    observeWebVitals((report) => reports.push(report))

    emit("largest-contentful-paint", [{ startTime: 2000 }])
    emit("layout-shift", [
      { startTime: 100, value: 0.05, hadRecentInput: false }
    ])
    emit("event", [{ interactionId: 1, duration: 150 }])
    emit("paint", [
      { name: "first-contentful-paint", startTime: 1200 },
      { name: "first-paint", startTime: 900 }
    ])
    flush()

    expect(reports).toEqual([
      {
        route: "/mods/[module]",
        lcp: 2000,
        lcp_rating: "good",
        cls: 0.05,
        cls_rating: "good",
        fcp: 1200,
        fcp_rating: "good",
        ttfb: 120,
        ttfb_rating: "good",
        inp: 150,
        inp_rating: "good"
      }
    ])
  })

  it("omits metrics that were not recorded", () => {
    const reports: WebVitalsReport[] = []
    observeWebVitals((report) => reports.push(report))

    emit("largest-contentful-paint", [{ startTime: 3000 }])
    flush()

    expect(reports).toEqual([
      { route: "/mods/[module]", lcp: 3000, lcp_rating: "needs-improvement" }
    ])
  })

  it("rates metrics against thresholds", () => {
    navigationTiming = { responseStart: 2000 }
    const reports: WebVitalsReport[] = []
    observeWebVitals((report) => reports.push(report))

    emit("largest-contentful-paint", [{ startTime: 4100 }])
    emit("layout-shift", [
      { startTime: 100, value: 0.3, hadRecentInput: false }
    ])
    emit("event", [{ interactionId: 1, duration: 600 }])
    emit("paint", [{ name: "first-contentful-paint", startTime: 3100 }])
    flush()

    expect(reports).toEqual([
      {
        route: "/mods/[module]",
        lcp: 4100,
        lcp_rating: "poor",
        cls: 0.3,
        cls_rating: "poor",
        fcp: 3100,
        fcp_rating: "poor",
        ttfb: 2000,
        ttfb_rating: "poor",
        inp: 600,
        inp_rating: "poor"
      }
    ])
  })

  it("treats threshold boundaries as good or needs-improvement", () => {
    navigationTiming = { responseStart: 800 }
    const reports: WebVitalsReport[] = []
    observeWebVitals((report) => reports.push(report))

    emit("largest-contentful-paint", [{ startTime: 2500 }])
    emit("event", [{ interactionId: 1, duration: 200 }])
    emit("paint", [{ name: "first-contentful-paint", startTime: 1800 }])
    flush()

    expect(reports).toEqual([
      {
        route: "/mods/[module]",
        lcp: 2500,
        lcp_rating: "good",
        fcp: 1800,
        fcp_rating: "good",
        ttfb: 800,
        ttfb_rating: "good",
        inp: 200,
        inp_rating: "good"
      }
    ])
  })

  it("does not report when no metrics were recorded", () => {
    const report = vi.fn()
    observeWebVitals(report)

    flush()

    expect(report).not.toHaveBeenCalled()
  })
})

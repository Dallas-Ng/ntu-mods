// Real-user Web Vitals via PerformanceObserver, with no dependencies. Routes
// are templated so a metric never carries a module code, slug or search query.
// Metrics are sent once, on the first hidden/pagehide: LCP, CLS and INP keep
// changing until the visitor leaves.

export type WebVitalMetric = {
  name: "LCP" | "INP" | "CLS" | "FCP" | "TTFB"
  value: number
  rating: "good" | "needs-improvement" | "poor"
  route: string
}

type Name = WebVitalMetric["name"]

const THRESHOLDS: Record<Name, [good: number, poor: number]> = {
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  INP: [200, 500],
  LCP: [2500, 4000],
  TTFB: [800, 1800]
}

// Static pages sharing a prefix with a parameterised route stay literal.
const ROUTES: [RegExp, string][] = [
  [
    /^\/mods\/[^/]+\/\d{4}\/[12ST](?:\/|$)/i,
    "/mods/[module]/[year]/[semester]"
  ],
  [/^\/mods\/[^/]+(?:\/|$)/i, "/mods/[module]"],
  [/^\/articles\/[^/]+(?:\/|$)/i, "/articles/[slug]"],
  [/^\/bde\/[^/]+(?:\/|$)/i, "/bde/[slug]"],
  [/^\/topics\/[^/]+(?:\/|$)/i, "/topics/[slug]"],
  [
    /^\/developers\/mcp\/(?!limits|tools|troubleshooting)[^/]+(?:\/|$)/i,
    "/developers/mcp/[client]"
  ]
]

type LayoutShift = PerformanceEntry & { value: number; hadRecentInput: boolean }
type ObserverInit = PerformanceObserverInit & { durationThreshold?: number }

const rate = (name: Name, value: number) => {
  const [good, poor] = THRESHOLDS[name]
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor"
}

const routeTemplate = (pathname: string) =>
  ROUTES.find(([pattern]) => pattern.test(pathname))?.[1] ?? pathname

export function observeWebVitals(report: (metric: WebVitalMetric) => void) {
  if (
    typeof PerformanceObserver === "undefined" ||
    typeof window === "undefined"
  )
    return
  const supported = PerformanceObserver.supportedEntryTypes ?? []
  const route = routeTemplate(location.pathname)
  const values = new Map<Name, number>()
  const observers: PerformanceObserver[] = []
  let sessionCls = 0
  let clsEntries: LayoutShift[] = []
  let inpDurations: number[] = []

  const record = (name: Name, value: number) => {
    if (Number.isFinite(value)) values.set(name, value)
  }
  const observe = (
    type: string,
    callback: PerformanceObserverCallback,
    extra?: ObserverInit
  ) => {
    if (!supported.includes(type)) return
    try {
      const observer = new PerformanceObserver(callback)
      observer.observe({ type, buffered: true, ...extra })
      observers.push(observer)
    } catch {}
  }

  observe("largest-contentful-paint", (list) => {
    const entries = list.getEntries()
    const last = entries[entries.length - 1]
    if (last) record("LCP", last.startTime)
  })
  observe("layout-shift", (list) => {
    for (const entry of list.getEntries() as LayoutShift[]) {
      if (entry.hadRecentInput) continue
      const first = clsEntries[0]
      const previous = clsEntries.at(-1)
      // A session window holds shifts under 1s apart, for at most 5s.
      const sameWindow =
        previous !== undefined &&
        entry.startTime - previous.startTime < 1000 &&
        entry.startTime - first.startTime < 5000
      sessionCls = sameWindow ? sessionCls + entry.value : entry.value
      clsEntries = sameWindow ? [...clsEntries, entry] : [entry]
      record("CLS", Math.max(values.get("CLS") ?? 0, sessionCls))
    }
  })
  observe(
    "event",
    (list) => {
      for (const entry of list.getEntries())
        if (entry.duration > 0) inpDurations.push(entry.duration)
      // Keep memory flat on long sessions; p98 only needs recent input.
      if (inpDurations.length > 200) inpDurations = inpDurations.slice(-200)
    },
    { durationThreshold: 40 }
  )
  observe("paint", (list) => {
    const fcp = list
      .getEntries()
      .find((entry) => entry.name === "first-contentful-paint")
    if (fcp) record("FCP", fcp.startTime)
  })
  try {
    const nav = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined
    if (nav?.responseStart) record("TTFB", nav.responseStart)
  } catch {}

  let flushed = false
  const flush = () => {
    if (flushed) return
    flushed = true
    if (inpDurations.length > 0) {
      const sorted = [...inpDurations].sort((a, b) => a - b)
      record("INP", sorted[Math.ceil(sorted.length * 0.98) - 1])
    }
    for (const [name, value] of values)
      report({ name, value, rating: rate(name, value), route })
    for (const observer of observers) observer.disconnect()
    document.removeEventListener("visibilitychange", onVisibilityChange)
    window.removeEventListener("pagehide", flush)
  }
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") flush()
  }
  document.addEventListener("visibilitychange", onVisibilityChange)
  window.addEventListener("pagehide", flush)
}

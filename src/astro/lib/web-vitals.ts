// Real-user Web Vitals via PerformanceObserver, with no dependencies. Routes
// are templated so a metric never carries a module code, slug or search query.
// Metrics are sent once, on the first hidden/pagehide: LCP, CLS and INP keep
// changing until the visitor leaves.

export type WebVitalsReport = {
  route: string
  lcp?: number
  lcp_rating?: Rating
  inp?: number
  inp_rating?: Rating
  cls?: number
  cls_rating?: Rating
  fcp?: number
  fcp_rating?: Rating
  ttfb?: number
  ttfb_rating?: Rating
}

type Name = "LCP" | "INP" | "CLS" | "FCP" | "TTFB"
type Rating = "good" | "needs-improvement" | "poor"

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
type EventTiming = PerformanceEntry & { interactionId?: number }
type ObserverInit = PerformanceObserverInit & { durationThreshold?: number }

const rate = (name: Name, value: number) => {
  const [good, poor] = THRESHOLDS[name]
  return value <= good ? "good" : value <= poor ? "needs-improvement" : "poor"
}

const routeTemplate = (pathname: string) =>
  ROUTES.find(([pattern]) => pattern.test(pathname))?.[1] ?? pathname

export function observeWebVitals(report: (report: WebVitalsReport) => void) {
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
  // Longest duration per interaction: a tap fires pointerdown, pointerup and
  // click, which share an interactionId and count as one interaction.
  const interactions = new Map<number, number>()
  // Every interaction seen, including any pruned from the map below.
  let interactionCount = 0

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
      for (const entry of list.getEntries() as EventTiming[]) {
        // Hovers and other events with no interactionId are not interactions.
        const id = entry.interactionId
        if (!id) continue
        if (!interactions.has(id)) interactionCount++
        interactions.set(
          id,
          Math.max(interactions.get(id) ?? 0, entry.duration)
        )
      }
      // Keep memory flat on long sessions: only the longest few matter.
      if (interactions.size > 200) {
        const longest = [...interactions].sort((a, b) => b[1] - a[1])
        interactions.clear()
        for (const [id, duration] of longest.slice(0, 100))
          interactions.set(id, duration)
      }
    },
    // The smallest threshold allowed, so fast interactions count too.
    { durationThreshold: 16 }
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
    if (interactions.size > 0) {
      // INP is the worst interaction, ignoring one outlier per 50.
      const sorted = [...interactions.values()].sort((a, b) => b - a)
      const skip = Math.floor(interactionCount / 50)
      record("INP", sorted[Math.min(sorted.length - 1, skip)])
    }
    if (values.size > 0) {
      const payload: WebVitalsReport = { route }
      for (const [name, value] of values) {
        const key = name.toLowerCase() as Lowercase<Name>
        payload[key] = value
        payload[`${key}_rating`] = rate(name, value)
      }
      report(payload)
    }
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

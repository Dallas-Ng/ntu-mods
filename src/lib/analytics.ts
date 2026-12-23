import type { PostHogInterface as PostHog, Properties } from "posthog-js"

import type { AnalyticsEvent } from "@/lib/analytics-events"
import { hasAnalyticsConsent } from "@/lib/consent"

export type { AnalyticsEvent } from "@/lib/analytics-events"

// posthog-js is loaded after the page has finished loading
// (@/astro/lib/posthog-client-init), so it never competes with the page's own
// scripts. Until then, events wait here and are sent once it is ready. This
// file only imports PostHog's types, so importing track() doesn't pull the
// SDK into the page's initial download.
let client: PostHog | null = null
let queue: ((ph: PostHog) => void)[] | null = []
let resolveReady: (ph: PostHog | null) => void = () => {}
const ready = new Promise<PostHog | null>((resolve) => (resolveReady = resolve))

// Extra properties attached to every $pageview for the current page, set by
// components that know more about what is being viewed than the URL does.
let pageViewProps: Properties = {}

export function setPageViewProperties(props: Properties) {
  pageViewProps = { ...pageViewProps, ...props }
}

export function getPageViewProperties(): Properties {
  return pageViewProps
}

export function discardPendingAnalytics() {
  if (queue) queue.length = 0
}

// Called by posthog-client-init: with the client once it has initialised, or
// with null when PostHog is off (no token), which drops anything queued.
export function setAnalyticsClient(ph: PostHog | null) {
  client = ph
  if (ph && hasAnalyticsConsent()) for (const send of queue ?? []) send(ph)
  queue = null
  resolveReady(ph)
}

// Key conversion and marketing events that are also mirrored to GA4. Product
// and UX events stay in PostHog only.
export const GA4_FORWARDED_EVENTS: ReadonlySet<AnalyticsEvent> = new Set([
  "academic_calendar_downloaded",
  "academic_calendar_feed_copied",
  "academic_calendar_link_clicked",
  "academic_calendar_subscribed",
  "calendar_downloaded",
  "feedback_submitted",
  "landing_link_clicked",
  "landing_page_module_clicked",
  "make_my_timetable_clicked",
  "mod_searched",
  "module_added",
  "timetable_copied",
  "timetable_generation_completed",
  "timetable_screenshot_clicked",
  "timetable_shared",
  "tool_opened"
])

// The one place the client calls posthog.capture (oxlint enforces it), so
// every event name is checked against ANALYTICS_EVENTS.
export function track(event: AnalyticsEvent, properties?: Properties) {
  if (!hasAnalyticsConsent()) return
  if (GA4_FORWARDED_EVENTS.has(event) && typeof window !== "undefined") {
    const gtag = (window as unknown as { gtag?: unknown }).gtag
    if (typeof gtag === "function") gtag("event", event, properties)
  }
  if (client) client.capture(event, properties)
  else queue?.push((ph) => ph.capture(event, properties))
}

// Last report time per feature + message. A repeated failure (e.g. in a loop
// or on every keystroke) would otherwise send one exception per call.
const lastReportedError = new Map<string, number>()
const ERROR_REPORT_INTERVAL_MS = 60_000

// Reports a caught error to PostHog error tracking, tagged with the feature it
// came from so it can be filtered there (`feature` property). Use it in every
// catch that swallows an error, so failures the user sees (or never sees) are
// visible to us. Never put personal data (transcript text, names) in properties.
export function reportError(
  feature: string,
  error: unknown,
  properties?: Properties
) {
  // Dropped connections (offline, tab closed, blocker) and navigations that
  // abort a request are not our bugs.
  if (
    error instanceof TypeError &&
    /^(Failed to fetch|Load failed|NetworkError)/.test(error.message)
  )
    return
  if (
    (error instanceof Error && error.name === "AbortError") ||
    (typeof DOMException !== "undefined" &&
      error instanceof DOMException &&
      error.name === "AbortError")
  )
    return
  const props = { feature, ...properties }
  if (import.meta.env.DEV) console.error(`[${feature}]`, error, props)
  if (!hasAnalyticsConsent()) return
  const key = `${feature}:${error instanceof Error ? error.message : String(error)}`
  const now = Date.now()
  if (now - (lastReportedError.get(key) ?? 0) < ERROR_REPORT_INTERVAL_MS) return
  lastReportedError.set(key, now)
  if (client) client.captureException(error, props)
  else queue?.push((ph) => ph.captureException(error, props))
}

// Resolves with PostHog once loaded, or null if it is off or takes longer
// than timeoutMs.
export async function whenAnalyticsReady(
  timeoutMs: number
): Promise<PostHog | null> {
  if (!hasAnalyticsConsent()) return null
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs)
  })
  try {
    const ph = await Promise.race([ready, timeout])
    return hasAnalyticsConsent() ? ph : null
  } finally {
    clearTimeout(timer)
  }
}

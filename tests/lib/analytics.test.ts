import type { PostHogInterface } from "posthog-js"
import { afterEach, describe, expect, it, vi } from "vitest"

// The module keeps the client and queue at module scope, so each test gets a
// fresh copy.
const { hasAnalyticsConsent } = vi.hoisted(() => ({
  hasAnalyticsConsent: vi.fn(() => true)
}))
vi.mock("@/lib/consent", () => ({ hasAnalyticsConsent }))

const load = async () => {
  vi.resetModules()
  return import("@/lib/analytics")
}

const fakeClient = () => {
  const capture = vi.fn()
  const captureException = vi.fn()
  const ph = { capture, captureException } as unknown as PostHogInterface
  return { ph, capture, captureException }
}

describe("analytics", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    hasAnalyticsConsent.mockReturnValue(true)
  })

  it("drops events before opt-in and following withdrawal", async () => {
    const a = await load()
    hasAnalyticsConsent.mockReturnValue(false)
    a.track("module_added")
    hasAnalyticsConsent.mockReturnValue(true)
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)
    expect(capture).not.toHaveBeenCalled()

    hasAnalyticsConsent.mockReturnValue(false)
    a.track("module_added")
    expect(capture).not.toHaveBeenCalled()
    await expect(a.whenAnalyticsReady(1000)).resolves.toBeNull()
  })

  it("queues events until PostHog loads, then sends them in order", async () => {
    const a = await load()
    a.track("module_added", { module_code: "SC1003" })
    a.track("tool_opened")
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)
    expect(capture.mock.calls).toEqual([
      ["module_added", { module_code: "SC1003" }],
      ["tool_opened", undefined]
    ])
    a.track("timetable_copied")
    expect(capture).toHaveBeenLastCalledWith("timetable_copied", undefined)
  })

  it("discards queued events on withdrawal before PostHog loads", async () => {
    const a = await load()
    a.track("module_added")
    a.discardPendingAnalytics()
    a.track("tool_opened")
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)
    expect(capture.mock.calls).toEqual([["tool_opened", undefined]])
  })

  it("reportError tags the feature and queues until PostHog loads", async () => {
    const a = await load()
    const err = new Error("boom")
    a.reportError("modules_fetch", err, { year: "2026" })
    const { ph, captureException } = fakeClient()
    a.setAnalyticsClient(ph)
    expect(captureException).toHaveBeenCalledWith(err, {
      feature: "modules_fetch",
      year: "2026"
    })
    a.reportError("exams_fetch", err)
    expect(captureException).toHaveBeenLastCalledWith(err, {
      feature: "exams_fetch"
    })
  })

  it("reportError is dropped when PostHog is off", async () => {
    const a = await load()
    a.reportError("modules_fetch", new Error("boom"))
    a.setAnalyticsClient(null)
    const { ph, captureException } = fakeClient()
    a.setAnalyticsClient(ph)
    expect(captureException).not.toHaveBeenCalled()
  })

  it("drops queued and later events when PostHog is off", async () => {
    const a = await load()
    a.track("module_added")
    a.setAnalyticsClient(null)
    a.track("module_added")
    await expect(a.whenAnalyticsReady(1000)).resolves.toBeNull()
    // Nothing was kept: a client that turns up afterwards gets no backlog.
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)
    expect(capture).not.toHaveBeenCalled()
  })

  it("reportError drops transient fetch and abort errors", async () => {
    const a = await load()
    a.setAnalyticsClient(null)
    const { ph, captureException } = fakeClient()
    a.setAnalyticsClient(ph)
    a.reportError("modules_fetch", new TypeError("Failed to fetch"))
    const named = new Error("aborted")
    named.name = "AbortError"
    a.reportError("modules_fetch", named)
    a.reportError("modules_fetch", new DOMException("aborted", "AbortError"))
    expect(captureException).not.toHaveBeenCalled()
  })

  it("reportError keeps real TypeErrors and DOMExceptions", async () => {
    const a = await load()
    const { ph, captureException } = fakeClient()
    a.setAnalyticsClient(ph)
    const typeError = new TypeError("Cannot read properties of undefined")
    const quota = new DOMException("quota exceeded", "QuotaExceededError")
    a.reportError("modules_fetch", typeError)
    a.reportError("modules_fetch", quota)
    expect(captureException).toHaveBeenCalledWith(typeError, {
      feature: "modules_fetch"
    })
    expect(captureException).toHaveBeenCalledWith(quota, {
      feature: "modules_fetch"
    })
  })

  it("reportError throttles the same feature and message for 60s", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"))
    const a = await load()
    const { ph, captureException } = fakeClient()
    a.setAnalyticsClient(ph)

    a.reportError("modules_fetch", new Error("boom"))
    a.reportError("modules_fetch", new Error("boom"))
    expect(captureException).toHaveBeenCalledTimes(1)

    a.reportError("exams_fetch", new Error("boom"))
    a.reportError("modules_fetch", new Error("other"))
    expect(captureException).toHaveBeenCalledTimes(3)

    vi.advanceTimersByTime(59_999)
    a.reportError("modules_fetch", new Error("boom"))
    expect(captureException).toHaveBeenCalledTimes(3)

    vi.advanceTimersByTime(1)
    a.reportError("modules_fetch", new Error("boom"))
    expect(captureException).toHaveBeenCalledTimes(4)
  })

  it("reportError does not start the throttle without consent or for transient errors", async () => {
    const a = await load()
    const { ph, captureException } = fakeClient()
    a.setAnalyticsClient(ph)

    hasAnalyticsConsent.mockReturnValue(false)
    a.reportError("modules_fetch", new Error("boom"))
    hasAnalyticsConsent.mockReturnValue(true)
    a.reportError("modules_fetch", new TypeError("Failed to fetch"))
    expect(captureException).not.toHaveBeenCalled()

    a.reportError("modules_fetch", new Error("boom"))
    expect(captureException).toHaveBeenCalledTimes(1)
  })

  it("setPageViewProperties merges properties across calls", async () => {
    const a = await load()
    expect(a.getPageViewProperties()).toEqual({})
    a.setPageViewProperties({ page_type: "module", module_code: "SC1003" })
    a.setPageViewProperties({ module_code: "SC2001", year: "2026" })
    expect(a.getPageViewProperties()).toEqual({
      page_type: "module",
      module_code: "SC2001",
      year: "2026"
    })
  })

  it("whenAnalyticsReady waits for the client to become available", async () => {
    vi.useFakeTimers()
    const a = await load()
    const ready = a.whenAnalyticsReady(5000)
    const { ph } = fakeClient()
    a.setAnalyticsClient(ph)
    await expect(ready).resolves.toBe(ph)
  })

  it("whenAnalyticsReady gives up after the timeout", async () => {
    vi.useFakeTimers()
    const a = await load()
    const timedOut = a.whenAnalyticsReady(5000)
    vi.advanceTimersByTime(5000)
    await expect(timedOut).resolves.toBeNull()
  })

  it("mirrors forwarded events to GA4 and PostHog when consented", async () => {
    const gtag = vi.fn()
    vi.stubGlobal("window", { gtag })
    const a = await load()
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)

    a.track("module_added", { module_code: "SC1003" })
    a.track("tool_opened")

    expect(gtag.mock.calls).toEqual([
      ["event", "module_added", { module_code: "SC1003" }],
      ["event", "tool_opened", undefined]
    ])
    expect(capture.mock.calls).toEqual([
      ["module_added", { module_code: "SC1003" }],
      ["tool_opened", undefined]
    ])
  })

  it("does not send non-forwarded events to GA4", async () => {
    const gtag = vi.fn()
    vi.stubGlobal("window", { gtag })
    const a = await load()
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)

    // Pick an event that isn't in GA4_FORWARDED_EVENTS.
    a.track("timetable_imported")

    expect(gtag).not.toHaveBeenCalled()
    expect(capture).toHaveBeenCalledWith("timetable_imported", undefined)
  })

  it("forwards only the agreed conversion events to GA4", async () => {
    const { GA4_FORWARDED_EVENTS } = await load()
    expect(
      [...GA4_FORWARDED_EVENTS].sort(),
      "GA4 takes key conversions only. Update this list if the new event is one."
    ).toEqual([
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
  })

  it("does not send events to GA4 when consent is denied", async () => {
    const gtag = vi.fn()
    vi.stubGlobal("window", { gtag })
    hasAnalyticsConsent.mockReturnValue(false)
    const a = await load()
    const { ph, capture } = fakeClient()
    a.setAnalyticsClient(ph)

    a.track("module_added", { module_code: "SC1003" })

    expect(gtag).not.toHaveBeenCalled()
    expect(capture).not.toHaveBeenCalled()
  })
})

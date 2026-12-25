// @vitest-environment jsdom
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"
import type { ComponentType, ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/analytics", () => ({ reportError: vi.fn(), track: vi.fn() }))

const slot = (day: number) => ({
  key: "10001",
  type: "TUT",
  group: "T1",
  day,
  time: "0930-1020",
  venue: "TR1",
  remarks: "",
  duration: 2
})

const EXAMS = {
  SC9999: {
    date: "1 May 2027",
    day: 1,
    start_time: "9.00 am",
    end_time: "11.00 am",
    key: "SC9999",
    name: "OTHER"
  }
}

const ACCEPTED = [["TUT", "T1", 1, "0930-1020", "TR1", ""]]

const render = async (
  indexes: Record<string, unknown>,
  slots: unknown = ACCEPTED
) => {
  const entries: Record<string, string> = {
    "ntu-mods": JSON.stringify({
      state: {
        timetables: [{ SC1000: "10001" }, {}, {}, {}, {}],
        planSemesters: Array(5).fill(CURRENT_SEMESTER_CODE),
        acceptedClasses: [
          {
            SC1000: {
              semester: CURRENT_SEMESTER_CODE,
              index: "10001",
              slots,
              exam: null
            }
          }
        ]
      },
      version: 5
    })
  }
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries[key] ?? null,
    setItem: (key: string, value: string) => {
      entries[key] = value
    },
    removeItem: (key: string) => {
      delete entries[key]
    }
  })
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      Response.json(url.includes("/indexes/") ? indexes : EXAMS)
    )
  )
  vi.resetModules()

  const React = await import("react")
  const { createRoot } = await import("react-dom/client")
  const { default: ChangesDialog } =
    await import("@/components/timetable/timetable-changes-dialog")
  const { useBoundState } = await import("@/state/bound.state")
  const { ErrorBoundary } = await import("@/components/error-boundary")
  const { reportError, track } = await import("@/lib/analytics")
  const Boundary = ErrorBoundary as ComponentType<{
    feature: string
    children?: ReactNode
  }>

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await React.act(async () => {
    root.render(
      React.createElement(
        React.Fragment,
        null,
        React.createElement("p", null, "the rest of the page"),
        React.createElement(
          Boundary,
          { feature: "timetable_changes" },
          React.createElement(ChangesDialog)
        )
      )
    )
  })
  await React.act(async () => {
    // The review is its own chunk, so let that load too.
    await import("@/components/timetable/timetable-changes-review")
    await new Promise((resolve) => setTimeout(resolve, 50))
  })

  const dialog = () => document.querySelector('[role="dialog"]')
  const confirm = () =>
    [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "Update timetable"
    )
  // The wait lets React finish the closing dialog before jsdom goes away.
  const unmount = async () => {
    await React.act(async () => root.unmount())
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  return {
    React,
    dialog,
    confirm,
    unmount,
    useBoundState,
    reportError: vi.mocked(reportError),
    track: vi.mocked(track)
  }
}

describe("TimetableChangesDialog", () => {
  beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true))

  afterEach(() => {
    document.body.innerHTML = ""
    vi.unstubAllGlobals()
    vi.clearAllMocks()
    vi.resetModules()
  })

  it("stays shut when nothing changed", async () => {
    const { dialog, unmount } = await render({ SC1000: { "10001": [slot(1)] } })
    expect(dialog()).toBeNull()
    await unmount()
  })

  it("stays shut when the data did not load", async () => {
    const { dialog, unmount } = await render({})
    expect(dialog()).toBeNull()
    await unmount()
  })

  it("cannot be dismissed, and accepts the change on confirm", async () => {
    const { React, dialog, confirm, unmount, useBoundState } = await render({
      SC1000: { "10001": [slot(3)] }
    })
    expect(dialog()?.textContent).toContain("It was Monday, 9.30 am.")
    expect(dialog()?.textContent).toContain(
      "Your tutorial moved to Wednesday, 9.30 am"
    )
    expect(dialog()?.querySelector('[data-slot="dialog-close"]')).toBeNull()

    await React.act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      )
    })
    expect(dialog()).not.toBeNull()
    expect(
      useBoundState.getState().acceptedClasses[0].SC1000.slots?.[0][2]
    ).toBe(1)

    await React.act(async () => confirm()?.click())
    expect(dialog()).toBeNull()
    expect(
      useBoundState.getState().acceptedClasses[0].SC1000.slots?.[0][2]
    ).toBe(3)
    expect(useBoundState.getState().timetables[0]).toEqual({ SC1000: "10001" })
    await unmount()
  })

  it("will not confirm until a dropped index is decided", async () => {
    const { dialog, confirm, unmount } = await render({
      SC1000: { "10002": [slot(2)] }
    })
    expect(dialog()?.textContent).toContain("Index 10001 is no longer offered")
    expect(confirm()?.disabled).toBe(true)
    await unmount()
  })

  it("logs one opening and one answer, with counts only", async () => {
    const { React, confirm, unmount, track } = await render({
      SC1000: { "10001": [slot(3)] }
    })
    expect(track.mock.calls.map(([event]) => event)).toEqual([
      "timetable_changes_shown"
    ])
    const counts = { plan: 1, courses: 1, updated: 1, index_gone: 0 }
    expect(track.mock.calls[0][1]).toMatchObject({ ...counts, venue_only: 0 })

    await React.act(async () => confirm()?.click())
    expect(track).toHaveBeenCalledTimes(2)
    expect(track).toHaveBeenLastCalledWith(
      "timetable_changes_reviewed",
      expect.objectContaining({ ...counts, kept: 1, switched: 0, removed: 0 })
    )
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/SC1000|10001/)
    await unmount()
  })

  it("lets the student out, and reports it, when saving fails", async () => {
    const page = await render({ SC1000: { "10001": [slot(3)] } })
    const error = new Error("boom")
    await page.React.act(async () =>
      page.useBoundState.setState({
        confirmTimetableChanges: () => {
          throw error
        }
      })
    )
    await page.React.act(async () => page.confirm()?.click())
    expect(page.dialog()).toBeNull()
    expect(page.reportError).toHaveBeenCalledWith(
      "timetable_changes_save",
      error,
      expect.objectContaining({ courses: 1 })
    )
    expect(page.track).toHaveBeenCalledTimes(1)
    await page.unmount()
  })

  it("leaves the page standing when the saved record is unreadable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const page = await render({ SC1000: { "10001": [slot(3)] } }, 42)
    expect(page.dialog()).toBeNull()
    expect(document.body.textContent).toContain("the rest of the page")
    expect(page.reportError).toHaveBeenCalledWith(
      "timetable_changes",
      expect.any(Error)
    )
    await page.unmount()
  })
})

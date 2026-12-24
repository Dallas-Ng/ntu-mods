// @vitest-environment jsdom
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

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

const render = async (indexes: Record<string, unknown>) => {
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
              slots: [["TUT", "T1", 1, "0930-1020", "TR1", ""]],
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

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await React.act(async () => {
    root.render(React.createElement(ChangesDialog))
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
  return { React, dialog, confirm, unmount, useBoundState }
}

describe("TimetableChangesDialog", () => {
  beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true))

  afterEach(() => {
    document.body.innerHTML = ""
    vi.unstubAllGlobals()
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
})

// @vitest-environment jsdom
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const memoryStorage = (entries: Record<string, string>) => ({
  getItem: (key: string) => entries[key] ?? null,
  setItem: (key: string, value: string) => {
    entries[key] = value
  },
  removeItem: (key: string) => {
    delete entries[key]
  }
})

// Imports the notice fresh against a localStorage holding a saved plan, so the
// store and the component share one module instance.
const renderNotice = async (planSemesters: string[]) => {
  vi.stubGlobal(
    "localStorage",
    memoryStorage({
      "ntu-mods": JSON.stringify({
        state: {
          timetables: [{ CZ2001: "A1" }, {}, {}, {}, {}],
          planSemesters
        },
        version: 5
      })
    })
  )
  vi.resetModules()

  const React = await import("react")
  const { createRoot } = await import("react-dom/client")
  const { default: Notice } =
    await import("@/components/timetable/timetable-semester-notice")
  const { useBoundState } = await import("@/state/bound.state")

  const container = document.createElement("div")
  document.body.appendChild(container)
  const root = createRoot(container)
  await React.act(async () => {
    root.render(React.createElement(Notice))
  })

  // Unmounting updates Root, so it goes through act() as well.
  const unmount = () => React.act(async () => root.unmount())

  return { React, container, unmount, useBoundState }
}

describe("TimetableSemesterNotice", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  })

  afterEach(() => {
    document.body.innerHTML = ""
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it("warns when the saved plan was built for an earlier semester", async () => {
    const { container, unmount } = await renderNotice([
      "2020;1",
      "2020;1",
      "2020;1",
      "2020;1",
      "2020;1"
    ])

    expect(container.textContent).toContain("This plan was saved for AY2020 S1")
    expect(container.textContent).toContain("Start fresh")

    await unmount()
  })

  it("stays out of the way for a current plan", async () => {
    const { container, unmount } = await renderNotice(
      Array.from({ length: 5 }, () => CURRENT_SEMESTER_CODE)
    )

    expect(container.textContent).not.toContain("This plan was saved")

    await unmount()
  })

  it("Start fresh clears the plan and tags it for the current semester", async () => {
    const { React, container, unmount, useBoundState } = await renderNotice([
      "2020;1",
      "2020;1",
      "2020;1",
      "2020;1",
      "2020;1"
    ])

    const button = container.querySelector("button")
    expect(button?.textContent).toBe("Start fresh")

    await React.act(async () => {
      button?.click()
    })

    expect(useBoundState.getState().timetables[0]).toEqual({})
    expect(useBoundState.getState().planSemesters[0]).toBe(
      CURRENT_SEMESTER_CODE
    )
    expect(container.textContent).not.toContain("This plan was saved")

    await unmount()
  })
})

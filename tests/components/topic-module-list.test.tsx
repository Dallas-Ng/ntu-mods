// @vitest-environment jsdom
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { AllModule } from "@/types/mods"
import TopicModuleList from "@/components/topic-pages/topic-module-list"

const mod = (overrides: Partial<AllModule>): AllModule => ({
  code: "AA1000",
  title: "Example module",
  au: "3",
  ...overrides
})

const MODULES: AllModule[] = [
  mod({ code: "AA1001", noExam: true, noPrerequisites: true }),
  mod({ code: "AA1002", noExam: true }),
  mod({ code: "AA1003", noPrerequisites: true }),
  mod({ code: "AA1004", noExam: true, gradeType: "Pass/Fail" }),
  mod({ code: "AA1005", gradeType: "Pass/Fail", au: "4" }),
  mod({ code: "AA1006", au: "4" })
]

const button = (container: HTMLElement, startsWith: string) => {
  const match = [...container.querySelectorAll("button")].find((element) =>
    (element.textContent ?? "").startsWith(startsWith)
  )
  if (!match) throw new Error(`No button starting with "${startsWith}"`)
  return match
}

describe("TopicModuleList filter counts", () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root.render(
        createElement(TopicModuleList, {
          page: "/bde",
          modules: MODULES,
          year: "2026",
          semester: "2"
        })
      )
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it("counts each label button over the whole list at first", () => {
    expect(button(container, "No exam in timetable").textContent).toBe(
      "No exam in timetable3"
    )
    expect(button(container, "No prerequisites").textContent).toBe(
      "No prerequisites2"
    )
    expect(button(container, "Pass/Fail").textContent).toBe("Pass/Fail2")
  })

  it("recounts the other buttons within the selected label's set", () => {
    act(() => button(container, "No exam in timetable").click())

    expect(button(container, "No exam in timetable").textContent).toBe(
      "No exam in timetable3"
    )
    expect(button(container, "No prerequisites").textContent).toBe(
      "No prerequisites1"
    )
    expect(button(container, "Pass/Fail").textContent).toBe("Pass/Fail1")
    expect(container.textContent).toContain("3 of 6 modules")
  })

  it("disables a label button whose count drops to zero", () => {
    act(() => button(container, "No exam in timetable").click())
    act(() => button(container, "No prerequisites").click())

    const passFail = button(container, "Pass/Fail")
    expect(passFail.textContent).toBe("Pass/Fail0")
    expect(passFail.hasAttribute("disabled")).toBe(true)
    expect(passFail.getAttribute("aria-disabled")).toBe("true")
    expect(container.textContent).toContain("1 of 6 modules")
  })

  it("keeps a selected label enabled so it can be turned off", () => {
    act(() => button(container, "Pass/Fail").click())

    const passFail = button(container, "Pass/Fail")
    expect(passFail.getAttribute("data-state")).toBe("on")
    expect(passFail.hasAttribute("disabled")).toBe(false)
  })

  it("offers AU as a select rather than a row of toggles", () => {
    const select = container.querySelector(
      '[aria-label="Filter by academic units"]'
    )
    expect(select?.getAttribute("role")).toBe("combobox")
    expect(select?.textContent).toContain("Any AU")
  })
})

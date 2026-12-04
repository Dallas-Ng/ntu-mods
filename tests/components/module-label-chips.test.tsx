import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { MODULE_LABELS } from "@/lib/module-labels"
import { ModuleCardDetail } from "@/components/module-card"
import { ModuleLabelChips } from "@/components/mods/module-label-chips"

const mod = (overrides: Partial<AllModule> = {}): AllModule => ({
  code: "CZ2001",
  title: "Algorithms",
  au: "3",
  faculty: "CSC",
  categories: ["CORE"],
  isCurrentSemester: true,
  ...overrides
})

const html = (moduleData: AllModule) =>
  renderToString(
    createElement(ModuleCardDetail, { code: moduleData.code, moduleData })
  )

describe("ModuleCardDetail objective labels", () => {
  it("hides the BDE badge for a module NTU does not offer as a BDE", () => {
    expect(
      html(mod({ categories: ["GLOAD", "CORE"], notOfferedAsBde: true }))
    ).not.toContain(">BDE<")
  })

  it("keeps the BDE badge for a module NTU does offer as a BDE", () => {
    expect(html(mod({ categories: ["GLOAD"] }))).toContain(">BDE<")
  })

  it("marks a module in the exam timetable and one with prerequisites", () => {
    const out = html(mod({ hasExam: true }))
    expect(out).toContain('aria-label="Exam in timetable"')
    expect(out).toContain('aria-label="Has prerequisites"')
  })

  it("marks a module with prerequisites but no exam", () => {
    const out = html(mod({ noExam: true }))
    expect(out).not.toContain('aria-label="Exam in timetable"')
    expect(out).toContain('aria-label="Has prerequisites"')
  })

  it("marks neither for a module with no exam and no prerequisites", () => {
    const out = html(mod({ noExam: true, noPrerequisites: true }))
    expect(out).not.toContain('aria-label="Exam in timetable"')
    expect(out).not.toContain('aria-label="Has prerequisites"')
  })

  it("keeps the label text off the card, so the chip row stays one line", () => {
    const out = html(mod({ hasExam: true, gradeType: "Pass/Fail" }))
    expect(out).not.toContain(">No exam in timetable<")
    expect(out).not.toContain(">No prerequisites<")
    expect(out).toContain(">Pass/Fail<")
  })

  it("shows no chips when the module carries no labels", () => {
    const out = html(mod({ noExam: true, noPrerequisites: true }))
    expect(out).not.toContain("No exam in timetable")
    expect(out).not.toContain("No prerequisites")
    expect(out).not.toContain("aria-label=")
  })

  it("keeps the text chips the module page renders without a tooltip", () => {
    const out = renderToString(
      createElement(ModuleLabelChips, { labels: MODULE_LABELS, tooltip: false })
    )
    expect(out).toContain(">No exam in timetable<")
    expect(out).toContain(">No prerequisites<")
    expect(out).toContain(">Pass/Fail<")
    expect(out).not.toContain("aria-label=")
  })
})

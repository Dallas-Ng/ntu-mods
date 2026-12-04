import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { ModuleCardDetail } from "@/components/module-card"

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

  it("shows every objective label as a chip", () => {
    const out = html(
      mod({ noExam: true, noPrerequisites: true, gradeType: "Pass/Fail" })
    )
    expect(out).toContain("No exam in timetable")
    expect(out).toContain("No prerequisites")
    expect(out).toContain(">Pass/Fail<")
  })

  it("shows no chips when the module carries no labels", () => {
    expect(html(mod())).not.toContain("No exam in timetable")
  })
})

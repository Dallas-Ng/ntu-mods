import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { MODULE_LABELS, getModuleLabels, isBde } from "@/lib/module-labels"

const mod = (overrides: Partial<AllModule> = {}): AllModule => ({
  code: "CZ2001",
  title: "Algorithms",
  au: "3",
  faculty: "CSC",
  categories: ["CORE"],
  isCurrentSemester: true,
  ...overrides
})

describe("isBde", () => {
  it("requires the GLOAD category", () => {
    expect(isBde(mod({ categories: ["GLOAD"] }))).toBe(true)
    expect(isBde(mod({ categories: ["CORE", "GLOAD"] }))).toBe(true)
    expect(isBde(mod({ categories: ["CORE"] }))).toBe(false)
  })

  it("excludes modules NTU does not offer as BDEs", () => {
    expect(isBde(mod({ categories: ["GLOAD"], notOfferedAsBde: true }))).toBe(
      false
    )
  })

  it("treats a module with no categories as not a BDE", () => {
    expect(isBde(mod({ categories: undefined }))).toBe(false)
    expect(isBde(mod({ categories: [] }))).toBe(false)
  })
})

describe("MODULE_LABELS", () => {
  it("lists the three objective labels with their copy", () => {
    expect(MODULE_LABELS.map((l) => l.id)).toEqual([
      "noExam",
      "noPrerequisites",
      "passFail"
    ])
    expect(MODULE_LABELS.map((l) => l.label)).toEqual([
      "No exam in timetable",
      "No prerequisites",
      "Pass/Fail"
    ])
  })

  it("names the source of the no-exam label", () => {
    expect(MODULE_LABELS[0].description).toContain("exam timetable")
  })

  it("tests the field each label is built from", () => {
    const [noExam, noPrerequisites, passFail] = MODULE_LABELS
    expect(noExam.test(mod({ noExam: true }))).toBe(true)
    expect(noExam.test(mod({}))).toBe(false)
    expect(noPrerequisites.test(mod({ noPrerequisites: true }))).toBe(true)
    expect(noPrerequisites.test(mod({}))).toBe(false)
    expect(passFail.test(mod({ gradeType: "Pass/Fail" }))).toBe(true)
    expect(passFail.test(mod({ gradeType: "Letter" }))).toBe(false)
  })
})

describe("getModuleLabels", () => {
  it("returns every matching label in MODULE_LABELS order", () => {
    const labels = getModuleLabels(
      mod({ noExam: true, noPrerequisites: true, gradeType: "Pass/Fail" })
    )
    expect(labels.map((l) => l.id)).toEqual([
      "noExam",
      "noPrerequisites",
      "passFail"
    ])
  })

  it("returns nothing for a module with none of the flags", () => {
    expect(getModuleLabels(mod({}))).toEqual([])
  })
})

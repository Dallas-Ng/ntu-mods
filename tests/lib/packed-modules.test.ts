import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { packModules, unpackModules } from "@/lib/packed-modules"

describe("packModules", () => {
  it("round-trips every field a landing page list reads", () => {
    const modules: AllModule[] = [
      {
        code: "LJ9001",
        title: "Japanese Language Level 1",
        au: "3.0",
        faculty: "SOH",
        categories: ["GLOAD", "CORE"],
        noExam: true,
        noPrerequisites: true,
        gradeType: "Pass/Fail",
        isCurrentSemester: true
      },
      {
        code: "SC1001",
        title: "Data Structures & Algorithms",
        au: "3.0",
        faculty: "",
        categories: [],
        hasExam: true,
        notOfferedAsBde: true,
        isCurrentSemester: true
      }
    ]

    expect(unpackModules(packModules(modules))).toEqual(modules)
  })

  it("keeps a title with a separator in it on one row", () => {
    const [module] = unpackModules(
      packModules([{ code: "XX1000", title: "A | B\nC", au: "3" }])
    )
    expect(module.code).toBe("XX1000")
    expect(module.title).toBe("A / B C")
  })

  it("unpacks an empty list", () => {
    expect(unpackModules(packModules([]))).toEqual([])
  })
})

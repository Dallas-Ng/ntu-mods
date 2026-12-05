import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { LANDING_PAGES, getChildPages } from "@/config/landing-pages"
import {
  selectLandingModules,
  type SearchEntries
} from "@/lib/server/landing-data"
import * as json from "@/lib/server/db/json-source"

const modules: AllModule[] = [
  {
    code: "AI1001",
    title: "AI Basics",
    au: "3.0",
    categories: ["GLOAD"],
    isCurrentSemester: true
  },
  {
    code: "LK5001",
    title: "Korean Language Level 1",
    au: "3.0",
    categories: ["GLOAD"],
    isCurrentSemester: true,
    noExam: true
  },
  {
    code: "NOBDE1",
    title: "Not a BDE",
    au: "3.0",
    categories: ["GLOAD"],
    isCurrentSemester: true,
    notOfferedAsBde: true
  },
  {
    code: "OLD5001",
    title: "Old AI Module",
    au: "3.0",
    categories: ["GLOAD"],
    isCurrentSemester: false
  },
  {
    code: "PF5001",
    title: "Pass or Fail Module",
    au: "4.0",
    categories: ["GLOAD"],
    isCurrentSemester: true,
    gradeType: "Pass/Fail"
  },
  {
    code: "SC1005",
    title: "Digital Logic",
    au: "3.0",
    categories: ["CORE"],
    isCurrentSemester: true
  },
  {
    code: "SS5101",
    title: "Badminton",
    au: "3.0",
    categories: ["GLOAD"],
    isCurrentSemester: true,
    noExam: true,
    noPrerequisites: true
  }
]

const search: SearchEntries = {
  AI1001: ["AI Basics", "An introduction to artificial intelligence"],
  LK5001: ["Korean Language Level 1", ""],
  SC1005: [
    "Digital Logic",
    "Covers machine learning, deep learning and neural networks"
  ],
  SS5101: ["Badminton", "Practical court sessions"]
}

const codes = (selected: AllModule[]) => selected.map((module) => module.code)

describe("selectLandingModules", () => {
  it("lists current BDEs by code, honouring the BDE definition", () => {
    const selected = selectLandingModules({ kind: "bde" }, modules, search)
    expect(codes(selected)).toEqual(["AI1001", "LK5001", "PF5001", "SS5101"])
  })

  it("adds a label to the BDE filter", () => {
    const selected = selectLandingModules(
      { kind: "bde-label", label: "noExam" },
      modules,
      search
    )
    expect(codes(selected)).toEqual(["LK5001", "SS5101"])
  })

  it("adds a topic to the BDE filter", () => {
    const selected = selectLandingModules(
      { kind: "bde-topic", topic: "languages" },
      modules,
      search
    )
    expect(codes(selected)).toEqual(["LK5001"])
  })

  it("reads titles and descriptions for a topic and keeps every category", () => {
    const selected = selectLandingModules(
      { kind: "topic", topic: "ai" },
      modules,
      search
    )
    expect(codes(selected)).toEqual(["AI1001", "SC1005"])
  })

  it("returns nothing for an unknown topic", () => {
    expect(
      selectLandingModules({ kind: "topic", topic: "missing" }, modules, search)
    ).toEqual([])
  })
})

describe("current data", () => {
  it("gives every module page at least eight modules and every hub its children", () => {
    const [latest] = json.semestersWithOfferings()
    expect(latest).toBeDefined()

    const metadata = json.getAllModuleMetadata(latest.year, latest.semester)
    const exams = json.readExams(latest.sem)
    const current = Object.values(metadata)

    const currentModules: AllModule[] = current.map((module) => ({
      code: module.code,
      title: module.title,
      au: module.au,
      categories: module.categories ?? [],
      isCurrentSemester: true,
      ...(module.notOfferedAsBde === "true" && {
        notOfferedAsBde: true as const
      }),
      ...(Object.keys(exams).length > 0 &&
        exams[module.code] === undefined && { noExam: true as const }),
      ...(module.prerequisite === undefined && {
        noPrerequisites: true as const
      }),
      ...(module.gradeType !== undefined && {
        gradeType: module.gradeType
      })
    }))

    const entries = Object.fromEntries(
      current.map((module) => [
        module.code,
        [module.title, module.description ?? ""]
      ])
    ) as SearchEntries

    for (const page of LANDING_PAGES) {
      if (page.hub) {
        expect(
          getChildPages(page.path).length,
          `${page.path} children`
        ).toBeGreaterThanOrEqual(3)
        continue
      }
      expect(
        selectLandingModules(page.selector, currentModules, entries).length,
        page.path
      ).toBeGreaterThanOrEqual(8)
    }
  })
})

import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import {
  filterModules,
  filterModulesWithMatches,
  getGroupKey,
  getGroupLabel,
  groupModules,
  parseFilterList
} from "@/lib/filter-modules"

const mod = (overrides: Partial<AllModule> = {}): AllModule => ({
  code: "CZ2001",
  title: "Algorithms",
  au: "3",
  faculty: "CSC",
  categories: ["CORE"],
  isCurrentSemester: true,
  ...overrides
})

const baseOpts = {
  searchTerm: "",
  moduleType: "all",
  moduleFaculty: "all",
  moduleLevel: "all",
  currentOnly: false
}

describe("getGroupKey / getGroupLabel", () => {
  it("groups by level using the 3rd character of the code", () => {
    expect(getGroupKey(mod({ code: "CZ2001" }), "level")).toBe("2")
    expect(getGroupLabel("2", "level")).toBe("Level 2")
  })

  it("groups by the highest-priority category for type", () => {
    expect(getGroupKey(mod({ categories: ["CORE", "GERP"] }), "type")).toBe(
      "GERP"
    )
  })

  it("falls back to OTHER when a module has no categories", () => {
    expect(getGroupKey(mod({ categories: [] }), "type")).toBe("OTHER")
  })
})

describe("groupModules", () => {
  it("buckets modules and sorts level groups numerically", () => {
    const modules = [
      mod({ code: "CZ1001" }),
      mod({ code: "CZ2001" }),
      mod({ code: "CZ0001" })
    ]
    const groups = groupModules(modules, "level")
    expect(groups.map((g) => g.key)).toEqual(["0", "1", "2"])
    expect(groups[0].modules).toHaveLength(1)
  })

  it("sorts non-level/au groupings alphabetically by label", () => {
    const modules = [
      mod({ code: "A", faculty: "EEE" }),
      mod({ code: "B", faculty: "CSC" })
    ]
    const groups = groupModules(modules, "faculty")
    expect(groups.map((g) => g.key)).toEqual(["CSC", "EEE"])
  })
})

describe("parseFilterList", () => {
  it("treats all/empty as no filter and splits lists", () => {
    expect(parseFilterList("all")).toEqual([])
    expect(parseFilterList("")).toEqual([])
    expect(parseFilterList(undefined)).toEqual([])
    expect(parseFilterList("2")).toEqual(["2"])
    expect(parseFilterList("2,3")).toEqual(["2", "3"])
  })
})

describe("filterModules", () => {
  it("filters to current-semester modules only", () => {
    const modules = [
      mod({ code: "A", isCurrentSemester: true }),
      mod({ code: "B", isCurrentSemester: false })
    ]
    const result = filterModules(modules, { ...baseOpts, currentOnly: true })
    expect(result.map((m) => m.code)).toEqual(["A"])
  })

  it("filters by favourites", () => {
    const modules = [mod({ code: "A" }), mod({ code: "B" })]
    const result = filterModules(modules, {
      ...baseOpts,
      favouritesOnly: true,
      favouriteModules: ["B"]
    })
    expect(result.map((m) => m.code)).toEqual(["B"])
  })

  it("filters by module type/faculty/level", () => {
    const modules = [
      mod({ code: "CZ2001", categories: ["CORE"], faculty: "CSC" }),
      mod({ code: "EE2001", categories: ["GERP"], faculty: "EEE" })
    ]
    expect(
      filterModules(modules, { ...baseOpts, moduleType: "GERP" }).map(
        (m) => m.code
      )
    ).toEqual(["EE2001"])
    expect(
      filterModules(modules, { ...baseOpts, moduleFaculty: "CSC" }).map(
        (m) => m.code
      )
    ).toEqual(["CZ2001"])
    expect(
      filterModules(modules, {
        ...baseOpts,
        moduleLevel: "2"
      }).map((m) => m.code)
    ).toEqual(["CZ2001", "EE2001"])
  })

  it("accepts several comma-separated values per filter", () => {
    const modules = [
      mod({ code: "CZ2001", categories: ["CORE"], faculty: "CSC" }),
      mod({ code: "EE3001", categories: ["GERP"], faculty: "EEE" }),
      mod({ code: "ME4001", categories: ["GLOAD"], faculty: "ME" })
    ]
    const codes = (o: Partial<typeof baseOpts>) =>
      filterModules(modules, { ...baseOpts, ...o }).map((m) => m.code)
    expect(codes({ moduleLevel: "2,3" })).toEqual(["CZ2001", "EE3001"])
    expect(codes({ moduleType: "CORE,GLOAD" })).toEqual(["CZ2001", "ME4001"])
    expect(codes({ moduleFaculty: "EEE,ME" })).toEqual(["EE3001", "ME4001"])
  })

  it("the BDE type filter excludes modules NTU does not offer as BDEs", () => {
    const modules = [
      mod({ code: "A", categories: ["GLOAD"] }),
      mod({ code: "B", categories: ["GLOAD"], notOfferedAsBde: true })
    ]
    const result = filterModules(modules, { ...baseOpts, moduleType: "GLOAD" })
    expect(result.map((m) => m.code)).toEqual(["A"])
  })

  it("keeps other type filters on the raw categories", () => {
    const modules = [
      mod({ code: "A", categories: ["CORE"] }),
      mod({ code: "B", categories: ["GLOAD"], notOfferedAsBde: true })
    ]
    expect(
      filterModules(modules, { ...baseOpts, moduleType: "CORE" }).map(
        (m) => m.code
      )
    ).toEqual(["A"])
  })

  it("requires every listed module label to match", () => {
    const modules = [
      mod({ code: "A", noExam: true, noPrerequisites: true }),
      mod({ code: "B", noExam: true }),
      mod({ code: "C" })
    ]
    const codes = (moduleLabels: string) =>
      filterModules(modules, { ...baseOpts, moduleLabels }).map((m) => m.code)
    expect(codes("noExam")).toEqual(["A", "B"])
    expect(codes("noExam,noPrerequisites")).toEqual(["A"])
    expect(codes("noPrerequisites,noExam")).toEqual(["A"])
    expect(codes("all")).toEqual(["A", "B", "C"])
  })

  it("filters pass/fail modules by grade type", () => {
    const modules = [
      mod({ code: "A", gradeType: "Pass/Fail" }),
      mod({ code: "B", gradeType: "Letter" }),
      mod({ code: "C" })
    ]
    expect(
      filterModules(modules, { ...baseOpts, moduleLabels: "passFail" }).map(
        (m) => m.code
      )
    ).toEqual(["A"])
  })

  it("ranks code matches before title matches for a course-code-shaped query", () => {
    const modules = [
      mod({ code: "AB1234", title: "CZ2001 in the description" }),
      mod({ code: "CZ2001", title: "Algorithms" })
    ]
    const result = filterModules(modules, { ...baseOpts, searchTerm: "cz2001" })
    expect(result.map((m) => m.code)).toEqual(["CZ2001", "AB1234"])
  })

  it("matches a word query on a word start in the title", () => {
    const modules = [
      mod({ code: "CZ2001", title: "Algorithms" }),
      mod({ code: "MH1000", title: "Calculus" })
    ]
    const result = filterModules(modules, {
      ...baseOpts,
      searchTerm: "algorithms"
    })
    expect(result.map((m) => m.code)).toEqual(["CZ2001"])
  })

  it("reuses cached lowercased titles without changing results", () => {
    const module = mod({ code: "CZ2001", title: "Algorithms" })
    const byTitle = (searchTerm: string) =>
      filterModules([module], { ...baseOpts, searchTerm }).map((m) => m.code)

    expect(byTitle("algorithms")).toEqual(["CZ2001"])
    expect(byTitle("algorithms")).toEqual(["CZ2001"])
    expect(byTitle("nope")).toEqual([])

    module.title = "Data Structures"
    expect(byTitle("algorithms")).toEqual([])
    expect(byTitle("data")).toEqual(["CZ2001"])
  })

  it("matches short queries on word starts, so 'ai' does not match inside words", () => {
    const modules = [
      mod({ code: "DP2001", title: "Painting with Oil and Acrylic" }),
      mod({ code: "SC1315", title: "Artificial Intelligence" }),
      mod({ code: "BC3409", title: "AI in Accounting" })
    ]
    const result = filterModules(modules, { ...baseOpts, searchTerm: "ai" })
    expect(result.map((m) => m.code)).toEqual(["SC1315", "BC3409"])
  })

  it("searches descriptions once the search file has loaded", () => {
    const modules = [
      mod({ code: "CZ1011", title: "Programming Fundamentals" }),
      mod({ code: "CZ2001", title: "Algorithms" })
    ]
    const descriptions: Record<string, [string, string]> = {
      CZ1011: ["Programming Fundamentals", "Uses Python for data analysis"]
    }

    expect(
      filterModules(modules, { ...baseOpts, searchTerm: "python" }).map(
        (m) => m.code
      )
    ).toEqual([])
    expect(
      filterModules(modules, {
        ...baseOpts,
        searchTerm: "python",
        descriptions
      }).map((m) => m.code)
    ).toEqual(["CZ1011"])
  })

  it("reports how each result matched, for search analytics", () => {
    const modules = [
      mod({ code: "CZ1011", title: "Programming Fundamentals" }),
      mod({ code: "CZ2001", title: "Algorithms" })
    ]
    const descriptions: Record<string, [string, string]> = {
      CZ1011: ["Programming Fundamentals", "Uses Python for data analysis"],
      CZ2001: ["Algorithms", "Python exercises in every lab"]
    }

    const { modules: results, matchedBy } = filterModulesWithMatches(modules, {
      ...baseOpts,
      searchTerm: "python",
      descriptions
    })

    expect(results.map((m) => m.code)).toEqual(["CZ1011", "CZ2001"])
    expect(matchedBy).toEqual({ CZ1011: "description", CZ2001: "description" })
  })

  it("filters by allowed days, requiring every slot of an index to be on an allowed day", () => {
    const modules = [mod({ code: "A" }), mod({ code: "B" })]
    const indexes = {
      A: { A1: [{ day: 1 }, { day: 3 }] },
      B: { B1: [{ day: 6 }] }
    } as unknown as import("@/hooks/use-season-indexes").SeasonIndexes
    const result = filterModules(modules, {
      ...baseOpts,
      allowedDays: [1, 3],
      indexes
    })
    expect(result.map((m) => m.code)).toEqual(["A"])
  })

  it("keeps a module with no index data when a day/time filter is active", () => {
    const modules = [mod({ code: "A" })]
    const result = filterModules(modules, {
      ...baseOpts,
      allowedDays: [1],
      indexes: {} as import("@/hooks/use-season-indexes").SeasonIndexes
    })
    expect(result.map((m) => m.code)).toEqual(["A"])
  })

  it("filters by time window, requiring every slot of an index to fit inside it", () => {
    const modules = [mod({ code: "A" }), mod({ code: "B" })]
    const indexes = {
      A: { A1: [{ time: "0900-1000" }] },
      B: { B1: [{ time: "0700-0800" }] }
    } as unknown as import("@/hooks/use-season-indexes").SeasonIndexes
    const result = filterModules(modules, {
      ...baseOpts,
      timeStart: 800,
      timeEnd: 1800,
      indexes
    })
    expect(result.map((m) => m.code)).toEqual(["A"])
  })
})

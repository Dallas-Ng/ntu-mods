import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { describeSlot, normaliseDate, searchModuleList } from "@/lib/mcp/shared"
import type { SearchArgs } from "@/lib/mcp/shared"

const slot = (over: Partial<Index> = {}): Index => ({
  key: "1",
  type: "LEC",
  group: "LE",
  day: 2,
  time: "0830-0920",
  venue: "LT1",
  remarks: "Wk1-13",
  duration: 2,
  ...over
})

describe("describeSlot", () => {
  it("names the day and keeps time, venue and remarks", () => {
    expect(describeSlot(slot())).toEqual({
      type: "LEC",
      group: "LE",
      day: "Tue",
      time: "0830-0920",
      venue: "LT1",
      remarks: "Wk1-13"
    })
  })

  it("marks online slots as having no fixed time", () => {
    expect(describeSlot(slot({ day: 0 }))).toMatchObject({
      day: "Online/TBA",
      time: "no fixed time"
    })
  })
})

describe("normaliseDate", () => {
  it("turns ISO dates into the lowercase written form exams use", () => {
    expect(normaliseDate("2026-11-23")).toBe("23 november 2026")
    expect(normaliseDate("2026-01-05")).toBe("5 january 2026")
  })

  it("lowercases written dates and trims", () => {
    expect(normaliseDate("  23 November 2026 ")).toBe("23 november 2026")
  })

  it("expands short months", () => {
    expect(normaliseDate("3 Nov 2026")).toBe("3 november 2026")
    expect(normaliseDate("03 Sept 2026")).toBe("3 september 2026")
  })

  it.each([
    "23/11/2026",
    "23 November",
    "tomorrow",
    "2026-13-01",
    "31 Feb 2026",
    "0026-11-23",
    " ".repeat(40) + "not-a-date",
    `2026-11-23${" ".repeat(35)}garbage`
  ])("rejects %s", (value) => {
    expect(() => normaliseDate(value)).toThrow(/is not a date/)
  })

  it("returns an empty string for blank input", () => {
    expect(normaliseDate("   ")).toBe("")
  })
})

const mod = (over: Partial<AllModule> = {}): AllModule => ({
  code: "AB1000",
  title: "Algebra",
  au: "3.0",
  faculty: "CSC",
  categories: [],
  isCurrentSemester: true,
  ...over
})

const args = (over: Partial<SearchArgs> = {}): SearchArgs => ({
  query: "",
  category: "all",
  school: "all",
  level: "all",
  currentOnly: true,
  limit: 25,
  ...over
})

describe("searchModuleList filters", () => {
  it("matches GLOAD only through the BDE definition", () => {
    const modules = [
      mod({
        code: "DP2001",
        title: "Digital Photography",
        categories: ["GLOAD"]
      }),
      mod({
        code: "DP2002",
        title: "Not a BDE",
        categories: ["GLOAD"],
        notOfferedAsBde: true
      })
    ]
    const result = searchModuleList(
      modules,
      args({ category: "GLOAD" }),
      "",
      {}
    )
    expect(result.modules.map((m) => m.code)).toEqual(["DP2001"])
    expect(result.modules[0].isBde).toBe(true)
  })

  it("applies label filters and reports the labels a module carries", () => {
    const modules = [
      mod({ code: "DP2001", noExam: true, noPrerequisites: true }),
      mod({ code: "DP2002", gradeType: "Pass/Fail" }),
      mod({ code: "DP2003" })
    ]
    const result = searchModuleList(
      modules,
      args({ noExam: true, noPrerequisites: true }),
      "",
      {}
    )
    expect(result.modules.map((m) => m.code)).toEqual(["DP2001"])
    expect(result.modules[0].labels).toEqual(["noExam", "noPrerequisites"])
    expect(result.modules[0].isBde).toBe(false)
  })

  it("searches descriptions only when the search file is passed", () => {
    const modules = [mod({ code: "DP2001", title: "Digital Photography" })]
    const descriptions: Record<string, [string, string]> = {
      DP2001: ["Digital Photography", "A study of film and cinema."]
    }
    expect(
      searchModuleList(modules, args({ query: "film" }), "", {}).modules
    ).toHaveLength(0)
    expect(
      searchModuleList(
        modules,
        args({ query: "film" }),
        "https://ntumods.com",
        descriptions
      ).modules.map((m) => m.code)
    ).toEqual(["DP2001"])
  })
})

describe("searchModuleList topics", () => {
  it("uses descriptions for a topic that spans every module", () => {
    const modules = [
      mod({ code: "DP2001", title: "Digital Photography" }),
      mod({ code: "DP2002", title: "Accounting" })
    ]
    const descriptions: Record<string, [string, string]> = {
      DP2001: ["Digital Photography", "A study of film and cinema."],
      DP2002: ["Accounting", "Financial statements."]
    }
    const result = searchModuleList(
      modules,
      args({ topic: "film" }),
      "",
      descriptions
    )
    expect(result.modules.map((m) => m.code)).toEqual(["DP2001"])
  })

  it("requires a BDE for a BDE-scoped topic", () => {
    const modules = [
      mod({ code: "LA5001", title: "French Level 1", categories: ["GLOAD"] }),
      mod({
        code: "LA5002",
        title: "French for Engineers",
        categories: ["CORE"]
      })
    ]
    const result = searchModuleList(
      modules,
      args({ topic: "languages" }),
      "",
      {}
    )
    expect(result.modules.map((m) => m.code)).toEqual(["LA5001"])
  })

  it("falls back to titles when there are no descriptions", () => {
    const modules = [
      mod({ code: "DP2001", title: "Film Studies" }),
      mod({ code: "DP2002", title: "Digital Media" })
    ]
    const result = searchModuleList(modules, args({ topic: "film" }), "", {})
    expect(result.modules.map((m) => m.code)).toEqual(["DP2001"])
  })
})

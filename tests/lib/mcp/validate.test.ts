import { describe, expect, it } from "vitest"

import {
  flagOf,
  limitOf,
  moduleCode,
  queryOf,
  searchFilters,
  semesterOf,
  topicOf
} from "@/lib/mcp/validate"
import { MODULE_TOPICS } from "@/lib/module-topics"
import { latestSemester, latestYear } from "@/lib/semesters"
import { ToolError } from "@/lib/webmcp/core"

describe("moduleCode", () => {
  it("uppercases and trims", () => {
    expect(moduleCode({ code: " sc1003 " })).toBe("SC1003")
  })

  it.each(["SC-1003", "", "A", "ABCDEFGHIJKLM", "../x", undefined])(
    "rejects %j",
    (code) => {
      expect(() => moduleCode({ code })).toThrow(ToolError)
    }
  )

  it("truncates long invalid input in the error message", () => {
    const long = "x".repeat(5000)
    let message = ""
    try {
      moduleCode({ code: long })
    } catch (error) {
      message = (error as ToolError).message
    }
    expect(message).toContain(`${"x".repeat(64)}…`)
    expect(message).not.toContain("x".repeat(65))
    expect(message.length).toBeLessThan(120)
  })
})

describe("semesterOf", () => {
  it("defaults to the latest semester", () => {
    expect(semesterOf({})).toEqual({
      year: latestYear,
      semester: latestSemester,
      isLatest: true
    })
  })

  it("accepts a listed older semester", () => {
    expect(semesterOf({ year: "2025", semester: "1" })).toMatchObject({
      year: "2025",
      semester: "1",
      isLatest: false
    })
  })

  it("trims whitespace and uppercases the semester", () => {
    expect(semesterOf({ year: " 2025 ", semester: " s " })).toMatchObject({
      year: "2025",
      semester: "S",
      isLatest: false
    })
  })

  it.each([
    { year: "2026", semester: "9" },
    { year: "20261", semester: "1" },
    { year: "../x", semester: "1" },
    { year: "1999", semester: "1" },
    { year: "2025" },
    { semester: "1" }
  ])("rejects %j", (args) => {
    expect(() => semesterOf(args)).toThrow(ToolError)
  })

  it("truncates long invalid input in the error message", () => {
    const long = "2".repeat(5000)
    let message = ""
    try {
      semesterOf({ year: long, semester: "1" })
    } catch (error) {
      message = (error as ToolError).message
    }
    expect(message).toContain(`${"2".repeat(64)}…`)
    expect(message).not.toContain("2".repeat(65))
    expect(message.length).toBeLessThan(140)
  })
})

describe("queryOf", () => {
  it("trims and allows 100 characters", () => {
    expect(queryOf("  data ")).toBe("data")
    expect(queryOf("x".repeat(100))).toHaveLength(100)
  })

  it("rejects 101 characters", () => {
    expect(() => queryOf("x".repeat(101))).toThrow(ToolError)
  })
})

describe("limitOf", () => {
  it("clamps to the maximum and falls back for bad values", () => {
    expect(limitOf(1000, 25, 100)).toBe(100)
    expect(limitOf(10, 25, 100)).toBe(10)
    expect(limitOf(2.9, 25, 100)).toBe(2)
    for (const bad of [0, -5, "abc", NaN, undefined, null]) {
      expect(limitOf(bad, 25, 100)).toBe(25)
    }
  })
})

describe("flagOf", () => {
  it("passes booleans through and leaves missing flags undefined", () => {
    expect(flagOf(true, "noExam")).toBe(true)
    expect(flagOf(false, "noExam")).toBe(false)
    expect(flagOf(undefined, "noExam")).toBeUndefined()
  })

  it.each(["true", 1, null, {}])("rejects %j", (value) => {
    expect(() => flagOf(value, "noExam")).toThrow(ToolError)
  })
})

describe("topicOf", () => {
  it("accepts every known topic slug and leaves a missing one undefined", () => {
    for (const topic of MODULE_TOPICS) {
      expect(topicOf(topic.slug)).toBe(topic.slug)
    }
    expect(topicOf(undefined)).toBeUndefined()
  })

  it("trims and lowercases topic slugs", () => {
    expect(topicOf(" FILM ")).toBe("film")
  })

  it.each(["nope", "", "../film", 1])("rejects %j", (value) => {
    expect(() => topicOf(value)).toThrow(ToolError)
  })
})

describe("searchFilters", () => {
  it("defaults every filter to all", () => {
    expect(searchFilters({})).toEqual({
      category: "all",
      level: "all",
      school: "all",
      au: undefined,
      noExam: undefined,
      noPrerequisites: undefined,
      passFail: undefined,
      topic: undefined
    })
  })

  it("carries the intent filters through", () => {
    expect(
      searchFilters({
        noExam: true,
        noPrerequisites: false,
        passFail: true,
        topic: "film"
      })
    ).toMatchObject({
      noExam: true,
      noPrerequisites: false,
      passFail: true,
      topic: "film"
    })
  })

  it("uppercases the school and treats ALL as no filter", () => {
    expect(searchFilters({ school: "csc" }).school).toBe("CSC")
    expect(searchFilters({ school: "all" }).school).toBe("all")
  })

  it("normalizes whitespace and case in filters", () => {
    expect(
      searchFilters({
        category: " core ",
        level: " 2 ",
        school: " csc ",
        topic: " Film "
      })
    ).toMatchObject({
      category: "CORE",
      level: "2",
      school: "CSC",
      topic: "film"
    })
    expect(
      searchFilters({ category: " ALL ", level: " All ", school: " ALL " })
    ).toMatchObject({ category: "all", level: "all", school: "all" })
    expect(searchFilters({ category: " bde " }).category).toBe("GLOAD")
  })

  it.each([
    { category: "CORE,GLOAD" },
    { category: "nope" },
    { level: "9" },
    { level: "1,2" },
    { school: "C S" },
    { school: "a,b" },
    { au: "three" },
    { noExam: "yes" },
    { noPrerequisites: 1 },
    { passFail: "true" },
    { topic: "everything" }
  ])("rejects %j", (args) => {
    expect(() => searchFilters(args)).toThrow(ToolError)
  })
})

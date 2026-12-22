import { describe, expect, it } from "vitest"

import { programmeAuArgs } from "@/lib/mcp/validate"
import { getLatestProgrammeAuCohort } from "@/lib/programme-au"
import { queryProgrammeAu } from "@/lib/programme-au-query"
import { ToolError } from "@/lib/webmcp/core"

import { setup } from "../lib/server/mcp/fixtures"

describe("programmeAuArgs", () => {
  it("defaults to the latest cohort, all categories and a limit of 10", () => {
    expect(programmeAuArgs({})).toEqual({
      query: "",
      id: undefined,
      category: "all",
      cohort: undefined,
      noPhysics: false,
      limit: 10
    })
  })

  it("normalises the inputs and caps the limit at 25", () => {
    expect(
      programmeAuArgs({
        query: "  aerospace ",
        id: " single-major/aerospace-engineering-pi ",
        category: " USP ",
        cohort: " 2026-2027 ",
        noPhysics: true,
        limit: 500
      })
    ).toEqual({
      query: "aerospace",
      id: "single-major/aerospace-engineering-pi",
      category: "usp",
      cohort: "2026-2027",
      noPhysics: true,
      limit: 25
    })
  })

  it.each([
    { category: "nope" },
    { category: "" },
    { noPhysics: "true" },
    { query: "x".repeat(101) },
    { id: "" },
    { id: "x".repeat(201) },
    { cohort: "" },
    { cohort: "x".repeat(21) }
  ])("rejects %j", (args) => {
    expect(() => programmeAuArgs(args)).toThrow(ToolError)
  })
})

describe("get_programme_au", () => {
  it("searches programmes by query and caps the result count", async () => {
    const { handlers } = setup()
    const result = await handlers.get_programme_au({
      query: "accountancy",
      limit: 5
    })
    const latest = getLatestProgrammeAuCohort()
    expect(result).toMatchObject({
      cohort: latest.cohort,
      updatedOn: latest.updatedOn,
      sourceUrl: latest.sourceUrl,
      noPhysics: false
    })
    expect(result.total).toBeGreaterThan(5)
    expect(result.shown).toBe(5)
    expect(result.programmes).toHaveLength(5)
    expect(result.programmes[0]).toMatchObject({
      name: expect.stringContaining("Accountancy"),
      category: "single-major"
    })
    expect(result.programmes[0].totals).toHaveProperty("total")
    // More than ten matches: totals only, no year-by-year breakdown.
    expect(result.programmes[0].years).toBeUndefined()
  })

  it("includes year-by-year totals when ten or fewer programmes match", async () => {
    const { handlers } = setup()
    const result = await handlers.get_programme_au({ query: "renaissance" })
    expect(result.total).toBe(2)
    expect(result.shown).toBe(2)
    for (const programme of result.programmes) {
      expect(programme.years).toBeDefined()
      expect(programme.years?.[0]).toMatchObject({
        year: 1,
        total: expect.any(Number)
      })
    }
  })

  it("filters by category", async () => {
    const { handlers } = setup()
    const result = await handlers.get_programme_au({
      category: "usp",
      limit: 25
    })
    expect(result.total).toBeGreaterThan(0)
    expect(
      result.programmes.every((programme) => programme.category === "usp")
    ).toBe(true)
  })

  it("returns an exact programme id with its year-by-year breakdown and cohort", async () => {
    const { handlers } = setup()
    const latest = getLatestProgrammeAuCohort()
    const result = await handlers.get_programme_au({
      id: "single-major/accountancy-group-a"
    })
    expect(result.found).toBe(true)
    expect(result.total).toBe(1)
    expect(result.programmes).toHaveLength(1)
    expect(result.programmes[0]).toMatchObject({
      id: "single-major/accountancy-group-a",
      name: "Accountancy (Group A)",
      cohort: latest.cohort
    })
    expect(result.programmes[0].years?.length).toBeGreaterThan(0)
  })

  it("returns a structured not-found result for an unknown id", async () => {
    const { handlers } = setup()
    const result = await handlers.get_programme_au({
      id: "not/a-real-programme"
    })
    expect(result).toMatchObject({
      found: false,
      total: 0,
      shown: 0,
      programmes: [],
      note: expect.stringContaining("No programme not/a-real-programme")
    })
  })

  it("falls back to the latest cohort for an unknown cohort", async () => {
    const { handlers } = setup()
    const latest = getLatestProgrammeAuCohort()
    const result = await handlers.get_programme_au({
      cohort: "1999-2000",
      query: "renaissance"
    })
    expect(result.cohort).toBe(latest.cohort)
    expect(result.total).toBeGreaterThan(0)
  })

  it("switches to no-physics totals when noPhysics is true", async () => {
    const { handlers } = setup()
    const id = "single-major/aerospace-engineering-pi"
    const standard = await handlers.get_programme_au({ id })
    const noPhysics = await handlers.get_programme_au({ id, noPhysics: true })
    expect(standard.programmes[0].totals.total).toBe(135)
    expect(noPhysics.programmes[0].totals.total).toBe(136)
    expect(standard.programmes[0].years?.[0].total).toBe(30)
    expect(noPhysics.programmes[0].years?.[0].total).toBe(31)
  })
})

describe("queryProgrammeAu", () => {
  it("flags an explicit unknown cohort", () => {
    const result = queryProgrammeAu({ cohort: "1999-2000" })
    expect(result.unknownCohort).toBe(true)
  })

  it("includes years on large list responses when includeYears is true", () => {
    const omitted = queryProgrammeAu({ query: "accountancy" })
    expect(omitted.total).toBeGreaterThan(10)
    expect(omitted.programmes[0].years).toBeUndefined()

    const included = queryProgrammeAu({
      query: "accountancy",
      includeYears: true
    })
    expect(included.programmes[0].years?.length).toBeGreaterThan(0)
  })
})

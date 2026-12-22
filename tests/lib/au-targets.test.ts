import { describe, expect, it } from "vitest"

import {
  editAuTargets,
  parseAuInput,
  parseStatedAuTargets,
  resolveAuTargets
} from "@/lib/au-targets"
import { parseDegreeAuditLines } from "@/lib/fgo"

// The table as pdf.js gives it: wrapped labels leave the numbers on their own
// line, between the two halves of the label.
const TABLE = [
  "AU Requirements",
  "AU Currently Pending",
  "Total AU",
  "Course Type Earned",
  "Required (AY2026 (AY2026 AU",
  "Core Courses 58 50 0 8 0",
  "Major Prescribed",
  "24 21 0 3 0",
  "Electives",
  "ICC - Common Core^ 32 32 0 0 0",
  "Broadening and",
  "21 12 0 0 9",
  "Deepening Electives",
  "Total 135 115 0 11 9",
  "Minimum AU of Letter-",
  "69 89 0 11 0",
  "Graded Courses",
  "Legend"
]
const STATED = { core: 58, majorPe: 24, icc: 32, bde: 21, total: 135 }
const PROGRAMME = { core: 60, majorPe: 20, icc: 30, bde: 20, total: 130 }

describe("parseStatedAuTargets", () => {
  it("reads the required column, including wrapped rows", () => {
    expect(parseStatedAuTargets(TABLE)).toEqual(STATED)
    expect(parseDegreeAuditLines(TABLE).requiredAu).toEqual(STATED)
  })

  it("rejects a table whose rows do not add up to the total", () => {
    const extraRow = TABLE.flatMap((line) =>
      line.startsWith("Total 135")
        ? ["Second Major Courses 30 0 0 0 30", "Total 165 115 0 11 39"]
        : [line]
    )
    expect(parseStatedAuTargets(extraRow)).toBeUndefined()
  })

  it("returns nothing without a table", () => {
    expect(parseStatedAuTargets(["Core Courses 58 50 0 8 0"])).toBeUndefined()
    expect(parseStatedAuTargets(["AU Requirements", "Legend"])).toBeUndefined()
  })
})

describe("resolveAuTargets", () => {
  it("prefers edits, then the PDF, then the programme", () => {
    const edited = { ...STATED, bde: 18, total: 132 }
    const all = { stated: STATED, programme: PROGRAMME }
    expect(resolveAuTargets({ ...all, edited })?.source).toBe("edited")
    expect(resolveAuTargets(all)).toEqual({
      targets: STATED,
      source: "degree_audit"
    })
    expect(resolveAuTargets({ programme: PROGRAMME })?.source).toBe("programme")
    expect(resolveAuTargets({})).toBeUndefined()
  })

  it("ignores the PDF when another programme is chosen", () => {
    const ids = { statedProgrammeId: "a", selectedProgrammeId: "b" }
    expect(
      resolveAuTargets({ stated: STATED, programme: PROGRAMME, ...ids })?.source
    ).toBe("programme")
  })
})

describe("editing", () => {
  it("moves the total with the buckets and keeps AUs outside them", () => {
    const scholar = { ...STATED, total: 145 }
    expect(editAuTargets(scholar, { bde: 24 }).total).toBe(148)
    expect(editAuTargets(STATED, { total: 130 })).toEqual({
      ...STATED,
      total: 130
    })
  })

  it("accepts only AUs in range", () => {
    expect(parseAuInput(" 21.5 ")).toBe(21.5)
    for (const raw of ["", "-1", "abc", "4000"]) {
      expect(parseAuInput(raw)).toBeUndefined()
    }
  })
})

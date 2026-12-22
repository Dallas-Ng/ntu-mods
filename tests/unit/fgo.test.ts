import { describe, expect, it } from "vitest"

import {
  parseDegreeAuditLines,
  parseTranscriptLines,
  summariseModBuckets,
  type Mod
} from "@/lib/fgo"

const DA_HEADER_LINES = [
  "Degree Audit",
  "Programme : COMPUTER SCIENCE",
  "Admission Year : 2024",
  "Cumulative Grade Point Average (CGPA) 4.00 FGO Quota (Total AU): 24",
  "Examination Results",
  "Academic Year 2024 ,Semester 1 Study Year 1",
  "Course Course AU Grade Course Type Course Group FGO Opt-In",
  "SC1001 DATA STRUCTURES 3 A C",
  "SC1002 SOFTWARE ENGINEERING 3 B C ICC",
  "HP1000 INTRODUCTION TO PSYCHOLOGY 3 B+ BDE",
  "SC1003 DESIGN THINKING 3 B P",
  "SC1004 ETHICS AND CIVICS 3 B GER-CORE",
  "SC1005 FREE ELECTIVE 3 B MINOR",
  "SC1006 FAILED MODULE 3 F C",
  "SC1007 WITHDRAWN MODULE 3 W C",
  "Total AU Earned 20",
  "CGPA 3.50",
  "Exam Status:- Satisfactory"
]

describe("parseDegreeAuditLines programme and course groups", () => {
  const parsed = parseDegreeAuditLines(DA_HEADER_LINES)
  const by = (code: string) => parsed.mods.find((m) => m.code === code)!

  it("extracts the programme and admission year from the header", () => {
    expect(parsed.programme).toBe("COMPUTER SCIENCE")
    expect(parsed.admissionYear).toBe(2024)
  })

  it("maps course type and group columns to courseGroup buckets", () => {
    expect(by("SC1001")).toMatchObject({
      courseGroup: "CORE",
      status: "graded"
    })
    expect(by("SC1002").courseGroup).toBe("ICC")
    expect(by("HP1000")).toMatchObject({
      courseGroup: "BDE",
      bde: true
    })
    expect(by("SC1003").courseGroup).toBe("MPE")
    expect(by("SC1004").courseGroup).toBe("ICC")
    expect(by("SC1005").courseGroup).toBe("OTHER")
    expect(by("SC1006").courseGroup).toBe("CORE")
    expect(by("SC1007")).toMatchObject({ grade: "W", courseGroup: "CORE" })
  })

  it("accepts Program / Cohort header spellings", () => {
    const parsedHeader = parseDegreeAuditLines([
      "Degree Audit",
      "Program : ACCOUNTANCY AND BUSINESS",
      "Cohort 2023/24",
      "Examination Results",
      "Academic Year 2023 ,Semester 2",
      "SC2001 PRINCIPLES OF ACCOUNTING 3 A C",
      "CGPA 3.80"
    ])
    expect(parsedHeader.programme).toBe("ACCOUNTANCY AND BUSINESS")
    expect(parsedHeader.admissionYear).toBe(2023)
  })

  it("falls back to the earliest term year and omits a missing programme", () => {
    const parsedFallback = parseDegreeAuditLines([
      "Degree Audit",
      "Examination Results",
      "Academic Year 2025 ,Semester 2",
      "SC2001 PRINCIPLES OF ACCOUNTING 3 A C",
      "Academic Year 2024 ,Semester 1",
      "SC2002 BUSINESS LAW 3 B BDE",
      "CGPA 3.80"
    ])
    expect(parsedFallback.programme).toBeUndefined()
    expect(parsedFallback.admissionYear).toBe(2024)
  })

  it("leaves ordinary transcript modules without a courseGroup", () => {
    const transcript = parseTranscriptLines([
      "2024-2025 SEMESTER 1",
      "SC1001 DATA STRUCTURES 3.0 A"
    ])
    expect(transcript.mods[0].courseGroup).toBeUndefined()
    expect(transcript.programme).toBeUndefined()
  })
})

describe("summariseModBuckets", () => {
  const parsed = parseDegreeAuditLines(DA_HEADER_LINES)

  function mod(overrides: Partial<Mod>): Mod {
    return {
      id: "test|MOD|0",
      code: "MOD1",
      name: "TEST MODULE",
      term: "2024-2025 SEMESTER 1",
      au: 3,
      grade: "A",
      gp: 5,
      status: "graded",
      locked: false,
      ...overrides
    }
  }

  it("sums earned AUs by group, tracks IP separately and skips non-earned grades", () => {
    const mods: Mod[] = [
      ...parsed.mods,
      mod({
        id: "1",
        code: "EX1001",
        au: 4,
        grade: "EX",
        status: "other",
        courseGroup: "MPE"
      }),
      mod({
        id: "2",
        code: "IP1001",
        au: 2,
        grade: "IP",
        status: "other",
        courseGroup: "ICC"
      }),
      mod({
        id: "3",
        code: "OT1001",
        au: 3,
        grade: "A",
        courseGroup: "OTHER"
      }),
      mod({
        id: "4",
        code: "FL1001",
        au: 5,
        grade: "F",
        status: "graded",
        gp: 0,
        courseGroup: "CORE"
      }),
      mod({
        id: "5",
        code: "WD1001",
        au: 6,
        grade: "W",
        status: "other",
        courseGroup: "BDE"
      }),
      ...["NR", "FAIL", "U", "LOA", "ABS", "IC", "I", "AUD"].map((grade, i) =>
        mod({
          id: `skip-${i}`,
          code: `SK${1000 + i}`,
          au: 3,
          grade,
          status: "other",
          courseGroup: "CORE"
        })
      )
    ]
    expect(summariseModBuckets(mods)).toEqual({
      core: 3,
      majorPe: 7,
      icc: 6,
      bde: 3,
      other: 6,
      total: 25,
      inProgress: 2
    })
  })

  it("deduplicates year-long modules so IP + earned counts only earned once", () => {
    const summary = summariseModBuckets([
      mod({
        id: "fyp-1",
        code: "SC4079",
        au: 8,
        grade: "IP",
        status: "other",
        courseGroup: "CORE"
      }),
      mod({
        id: "fyp-2",
        code: "SC4079",
        au: 8,
        grade: "A-",
        status: "graded",
        gp: 4.5,
        courseGroup: "CORE"
      })
    ])
    expect(summary).toEqual({
      core: 8,
      majorPe: 0,
      icc: 0,
      bde: 0,
      other: 0,
      total: 8,
      inProgress: 0
    })
  })

  it("counts modules without a courseGroup as other", () => {
    const summary = summariseModBuckets([
      mod({ code: "M1", au: 3 }),
      mod({ id: "2", code: "M2", au: 2, courseGroup: "CORE" }),
      mod({ id: "3", code: "M3", au: 4, grade: "F", gp: 0 })
    ])
    expect(summary).toEqual({
      core: 2,
      majorPe: 0,
      icc: 0,
      bde: 0,
      other: 3,
      total: 5,
      inProgress: 0
    })
  })
})

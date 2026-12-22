import { describe, expect, it } from "vitest"

import {
  parseDegreeAuditLines,
  parseTranscriptLines,
  summariseModBuckets,
  type Mod
} from "@/lib/fgo"
import {
  getProgrammeAuCohort,
  matchProgrammeFromDegreeAudit
} from "@/lib/programme-au"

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

  it("extracts no-colon Programme from two-column Degree Audit headers and matches end to end", () => {
    const parsedTwoCol = parseDegreeAuditLines([
      "Degree Audit",
      "Name ALEX TAN Home Address 12 Nanyang Ave",
      "Sex M",
      "Matric U2300001A Home Tel 60000000",
      "Programme Computer Science (CSC) Contact Tel 90000000",
      "Programme (for registration) Computer Email Address alex@e.ntu.edu.sg",
      "Science (CSC) Hall Address Hall 1 #02-10",
      "Student Type Full Time",
      "Study Year 4 English Proficiency Passed HW0001",
      "Study Year (for registration) 4 In-House Practical Training Not Eligible",
      "Minimum Period of Candidature 3.5 years Internship Status Passed",
      "Maximum Period of Candidature 6.0 years Internship Programme Professional",
      "Period of Candidature To-date 3.0 years Internship",
      "Cumulative Grade Point Average (CGPA) 4.32 Internship Organisation Example Corp",
      "Total (Grade Point x AU) for CGPA Computation 410 FGO Quota (Total AU): 24",
      "Total AU for CGPA Computation 95 FGO Exercised (Total AU): 0",
      "Overseas/Exchange Programme",
      "Examination Results",
      "Academic Year 2025 ,Semester 2 Study Year 4",
      "Course Course AU Grade Course Type Course Group FGO Opt-In",
      "SC4001 NEURAL NETWORKS 3 A P",
      "Total AU Earned 3",
      "CGPA 4.32"
    ])

    expect(parsedTwoCol.programme).toBe("Computer Science (CSC)")
    const matched = matchProgrammeFromDegreeAudit(
      getProgrammeAuCohort().programmes,
      parsedTwoCol.programme!
    )
    expect(matched?.id).toBe("single-major/computer-science-pi")
  })

  it("strips merged right-column labels, cuts at trailing (CODE) and drops values with leaked PII", () => {
    const withHomeTel = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Computer Science (CSC) Home Tel 60000000",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(withHomeTel.programme).toBe("Computer Science (CSC)")

    const withStreet = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Computer Science (CSC) Example Street",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(withStreet.programme).toBe("Computer Science (CSC)")

    const withEmail = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Computer Science (CSC) Email Address alex@e.ntu.edu.sg",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(withEmail.programme).toBe("Computer Science (CSC)")

    const leakedPhone = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Computer Science 60000000",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(leakedPhone.programme).toBeUndefined()

    const leakedEmail = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Computer Science alex@e.ntu.edu.sg",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(leakedEmail.programme).toBeUndefined()

    // Left-column rejection must not fall back to merged full-width lines.
    const rejectedLeftCol = parseDegreeAuditLines(
      [
        "Degree Audit",
        "Programme Computer Science (CSC)",
        "Examination Results",
        "Academic Year 2025 ,Semester 1",
        "SC1001 DATA STRUCTURES 3 A C"
      ],
      ["Degree Audit", "Programme Computer Science 60000000"]
    )
    expect(rejectedLeftCol.programme).toBeUndefined()
  })

  it("joins wrapped programme names in both left-column and merged-line paths", () => {
    const programmes = getProgrammeAuCohort().programmes

    const wrappedMerged = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Mechanical Engineering and Home Tel 60000000",
      "Economics (MEEC) Contact Tel 90000000",
      "Programme (for registration) Mechanical",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(wrappedMerged.programme).toBe(
      "Mechanical Engineering and Economics (MEEC)"
    )
    expect(
      matchProgrammeFromDegreeAudit(programmes, wrappedMerged.programme!)?.id
    ).toBe(
      "double-degree/double-degree-in-mechanical-engineering-and-economics-pi"
    )

    const wrappedDouble = parseDegreeAuditLines([
      "Degree Audit",
      "Programme Business and Computer",
      "Science (BCG)",
      "Student Type Full Time",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(wrappedDouble.programme).toBe("Business and Computer Science (BCG)")

    const wrappedLeftCol = parseDegreeAuditLines(
      [
        "Degree Audit",
        "Programme Computer Home Tel 60000000",
        "Science (CSC) Contact Tel 90000000",
        "Examination Results",
        "Academic Year 2025 ,Semester 1",
        "SC1001 DATA STRUCTURES 3 A C"
      ],
      [
        "Degree Audit",
        "Programme Computer",
        "Science (CSC)",
        "Student Type Full Time"
      ]
    )
    expect(wrappedLeftCol.programme).toBe("Computer Science (CSC)")
    expect(
      matchProgrammeFromDegreeAudit(programmes, wrappedLeftCol.programme!)?.id
    ).toBe("single-major/computer-science-pi")
  })

  it("ignores lookalike programme lines such as registration, internship and exchange", () => {
    const lookalikesOnly = parseDegreeAuditLines([
      "Degree Audit",
      "Programme (for registration) Computer",
      "Science (CSC)",
      "Maximum Period of Candidature 6.0 years Internship Programme Professional Internship",
      "Overseas/Exchange Programme",
      "Examination Results",
      "Academic Year 2025 ,Semester 1",
      "Programme Design 3 A C",
      "SC1001 DATA STRUCTURES 3 A C"
    ])
    expect(lookalikesOnly.programme).toBeUndefined()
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

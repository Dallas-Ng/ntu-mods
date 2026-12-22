import { afterEach, describe, expect, it, vi } from "vitest"

import {
  CATEGORY_SHORT_LABELS,
  MINOR_AU_REQUIREMENT,
  PROGRAMME_AU_STORAGE_KEY,
  computeBucketTargets,
  formatProgrammeDisplayName,
  getLatestProgrammeAuCohort,
  getProgrammeAuCohort,
  getProgrammeAuCohorts,
  getProgrammeById,
  matchProgrammeFromDegreeAudit,
  readSavedProgrammeSelection,
  resolveAu,
  saveProgrammeSelection,
  searchProgrammes,
  type ProgrammeAuEntry
} from "@/lib/programme-au"

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("programme AU cohorts", () => {
  it("lists cohorts newest first and resolves the latest file", () => {
    const cohorts = getProgrammeAuCohorts()
    expect(cohorts.length).toBeGreaterThan(0)
    const sorted = [...cohorts].sort((a, b) => b.cohort.localeCompare(a.cohort))
    expect(cohorts.map((c) => c.cohort)).toEqual(sorted.map((c) => c.cohort))
    const latest = getLatestProgrammeAuCohort()
    expect(latest.cohort).toBe(cohorts[0].cohort)
    const file = getProgrammeAuCohort()
    expect(file.cohort).toBe(latest.cohort)
    expect(file.programmes.length).toBe(latest.programmeCount)
  })

  it("falls back to the latest cohort for an unknown cohort", () => {
    const latest = getLatestProgrammeAuCohort()
    expect(getProgrammeAuCohort("1999-2000").cohort).toBe(latest.cohort)
    expect(getProgrammeAuCohort(latest.cohort).cohort).toBe(latest.cohort)
  })

  it("looks up a programme by id and returns undefined when missing", () => {
    const entry = getProgrammeById("single-major/accountancy-group-a")
    expect(entry).toMatchObject({
      id: "single-major/accountancy-group-a",
      name: "Accountancy (Group A)",
      category: "single-major"
    })
    expect(getProgrammeById("not/a-real-programme")).toBeUndefined()
  })
})

describe("constants", () => {
  it("exports the storage key, minor requirement and category labels", () => {
    expect(PROGRAMME_AU_STORAGE_KEY).toBe("ntumods:programme-au")
    expect(MINOR_AU_REQUIREMENT).toBe(15)
    expect(Object.keys(CATEGORY_SHORT_LABELS).sort()).toEqual([
      "cn-yang",
      "double-degree",
      "double-major",
      "integrated",
      "ngl",
      "second-major",
      "single-major",
      "taisp",
      "usp"
    ])
  })
})

describe("resolveAu", () => {
  it("returns the default AU, or the no-physics AU when requested and present", () => {
    expect(resolveAu(undefined)).toBe(0)
    expect(resolveAu({ au: 4 })).toBe(4)
    expect(resolveAu({ au: 4, noPhysicsAu: 5 })).toBe(4)
    expect(resolveAu({ au: 4, noPhysicsAu: 5 }, { noPhysics: true })).toBe(5)
    expect(resolveAu({ au: 4 }, { noPhysics: true })).toBe(4)
  })
})

describe("computeBucketTargets", () => {
  const entry = getProgrammeById("single-major/accountancy-group-a")!
  const physicsEntry = getProgrammeById(
    "single-major/aerospace-engineering-pi"
  )!

  it("sums the requirement buckets into the summary shape", () => {
    expect(computeBucketTargets(entry)).toEqual({
      core: 70,
      majorPe: 0,
      icc: 32,
      bde: 9,
      scholar: 0,
      total: 111,
      overlap: 0
    })
  })

  it("honours the no-physics option across every bucket", () => {
    const summary = computeBucketTargets(physicsEntry, { noPhysics: true })
    expect(summary.core).toBe(86)
    expect(summary.total).toBe(136)
    expect(computeBucketTargets(physicsEntry).core).toBe(85)
  })

  it("sums scholar buckets and reads overlap AU", () => {
    const synthetic: ProgrammeAuEntry = {
      id: "test/scholar",
      name: "Test Scholar",
      category: "usp",
      categoryLabel: "University Scholars Programme (USP)",
      durationYears: 4,
      flags: { hasOverlap: true },
      years: [],
      totals: {
        core: { au: 10, noPhysicsAu: 11 },
        uspCore: { au: 2 },
        uspPe: { au: 3 },
        taispCore: { au: 4 },
        taispMpe: { au: 5 },
        nglCore: { au: 1 },
        total: { au: 25, noPhysicsAu: 26, overlapAu: 4 }
      },
      page: 1
    }
    expect(computeBucketTargets(synthetic)).toMatchObject({
      core: 10,
      scholar: 15,
      total: 25,
      overlap: 4
    })
    expect(computeBucketTargets(synthetic, { noPhysics: true })).toMatchObject({
      core: 11,
      total: 26,
      overlap: 4
    })
  })
})

describe("searchProgrammes", () => {
  const cohort = getProgrammeAuCohort()
  const programmes = cohort.programmes

  it("matches query tokens across name, group and category", () => {
    const results = searchProgrammes(programmes, "computer science")
    expect(results.length).toBeGreaterThan(0)
    expect(
      results.every((p) =>
        `${p.id} ${p.name} ${p.group ?? ""} ${p.categoryLabel}`
          .toLowerCase()
          .includes("computer")
      )
    ).toBe(true)
    expect(searchProgrammes(programmes, "3-year business finance")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "single-major/3-year-business-finance" })
      ])
    )
  })

  it("filters by category, track and TBC visibility", () => {
    const pi = searchProgrammes(programmes, "", {
      category: "single-major",
      track: "pi"
    })
    expect(pi.length).toBeGreaterThan(0)
    expect(
      pi.every((p) => p.category === "single-major" && p.flags.hasPi)
    ).toBe(true)

    const wsdeg = searchProgrammes(programmes, "", { track: "wsdeg" })
    expect(wsdeg.length).toBeGreaterThan(0)
    expect(wsdeg.every((p) => p.flags.isWSDeg)).toBe(true)

    const accelerated = searchProgrammes(programmes, "", {
      track: "accelerated"
    })
    expect(accelerated.length).toBeGreaterThan(0)
    expect(accelerated.every((p) => p.flags.isAccelerated)).toBe(true)

    const pa = searchProgrammes(programmes, "", { track: "pa" })
    expect(pa.length).toBeGreaterThan(0)
    expect(pa.every((p) => p.flags.hasPa)).toBe(true)

    const tbcExcluded = searchProgrammes(programmes, "", { category: "ngl" })
    expect(tbcExcluded.length).toBeGreaterThan(0)
    expect(tbcExcluded.every((p) => !p.flags.isTbc)).toBe(true)
    const tbcIncluded = searchProgrammes(programmes, "", {
      category: "ngl",
      includeTbc: true
    })
    expect(tbcIncluded.some((p) => p.flags.isTbc)).toBe(true)
  })

  it("returns no results for a query that matches nothing", () => {
    expect(searchProgrammes(programmes, "zzzzzz")).toEqual([])
  })
})

describe("formatProgrammeDisplayName", () => {
  it("prefixes the group unless the name already includes it", () => {
    expect(
      formatProgrammeDisplayName({
        ...getProgrammeById("single-major/3-year-business-finance")!
      })
    ).toBe("3-Year Business: Finance")
    const noGroup = getProgrammeById("single-major/accountancy-group-a")!
    expect(formatProgrammeDisplayName(noGroup)).toBe("Accountancy (Group A)")
    const alreadyGrouped: ProgrammeAuEntry = {
      ...noGroup,
      name: "Accountancy (Group A)",
      group: "Accountancy (Group A)"
    }
    expect(formatProgrammeDisplayName(alreadyGrouped)).toBe(
      "Accountancy (Group A)"
    )
  })
})

describe("matchProgrammeFromDegreeAudit", () => {
  const programmes = getProgrammeAuCohort().programmes

  it("matches common single-major Degree Audit strings", () => {
    const cs = matchProgrammeFromDegreeAudit(programmes, "COMPUTER SCIENCE")
    expect(cs?.id).toBe("single-major/computer-science-pi")

    const csCode = matchProgrammeFromDegreeAudit(
      programmes,
      "Computer Science (CSC)"
    )
    expect(csCode?.id).toBe("single-major/computer-science-pi")

    const ceCode = matchProgrammeFromDegreeAudit(
      programmes,
      "Computer Engineering (CE)"
    )
    expect(ceCode?.id).toBe("single-major/computer-engineering-pi")

    const mech = matchProgrammeFromDegreeAudit(
      programmes,
      "MECHANICAL ENGINEERING"
    )
    expect(mech?.id).toBe("single-major/mechanical-engineering-pi")
  })

  it("matches full degree titles and double degrees accurately", () => {
    const csFromTitle = matchProgrammeFromDegreeAudit(
      programmes,
      "BACHELOR OF ENGINEERING (COMPUTER SCIENCE)"
    )
    expect(csFromTitle?.id).toBe("single-major/computer-science-pi")

    const csEcon = matchProgrammeFromDegreeAudit(
      programmes,
      "COMPUTER SCIENCE AND ECONOMICS"
    )
    expect(csEcon?.id).toBe(
      "double-degree/double-degree-in-computer-science-and-economics-pi"
    )
    expect(csEcon?.category).toBe("double-degree")

    const csEconDouble = matchProgrammeFromDegreeAudit(
      programmes,
      "BACHELOR OF ENGINEERING (COMPUTER SCIENCE) AND BACHELOR OF SOCIAL SCIENCES (ECONOMICS)"
    )
    expect(csEconDouble?.id).toBe(
      "double-degree/double-degree-in-computer-science-and-economics-pi"
    )
    expect(csEconDouble?.category).toBe("double-degree")

    const busCsDouble = matchProgrammeFromDegreeAudit(
      programmes,
      "BACHELOR OF BUSINESS AND BACHELOR OF ENGINEERING (COMPUTER SCIENCE)"
    )
    expect(busCsDouble?.id).toBe(
      "double-degree/double-degree-in-business-and-computer-science-with-nbs-professional-attachment"
    )
    expect(busCsDouble?.category).toBe("double-degree")

    expect(
      matchProgrammeFromDegreeAudit(
        programmes,
        "BACHELOR OF COMPUTING (HONS) IN COMPUTER SCIENCE"
      )?.id
    ).toBe("single-major/computer-science-pi")

    expect(
      matchProgrammeFromDegreeAudit(
        programmes,
        "BACHELOR OF ARTS (HONS) IN ECONOMICS"
      )?.id
    ).toBe("single-major/economics")

    expect(
      matchProgrammeFromDegreeAudit(
        programmes,
        "BACHELOR OF SOCIAL SCIENCES (HONS) IN PSYCHOLOGY"
      )?.id
    ).toBe("single-major/psychology")
  })

  it("rejects unknown, low-overlap and ambiguous queries", () => {
    expect(
      matchProgrammeFromDegreeAudit(
        programmes,
        "BACHELOR OF SCIENCE (EDUCATION)"
      )
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "MEDICINE")
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "ACCOUNTANCY AND BUSINESS")
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "BUSINESS AND COMPUTER SCIENCE")
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "Accountancy (ACC)")
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "Mechanical Engineering and")
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "Computer Science with")
    ).toBeUndefined()
    expect(
      matchProgrammeFromDegreeAudit(programmes, "Computer Science (")
    ).toBeUndefined()
  })

  it("excludes Individual Degree Requirements sub-rows", () => {
    const onlyIndividual = programmes.filter((p) =>
      p.group?.toLowerCase().includes("individual degree requirements")
    )
    expect(onlyIndividual.length).toBeGreaterThan(0)
    expect(
      matchProgrammeFromDegreeAudit(onlyIndividual, "ACCOUNTANCY (GROUP A)")
    ).toBeUndefined()
  })

  it("prefers the category named by the raw string", () => {
    const second = matchProgrammeFromDegreeAudit(
      programmes,
      "COMPUTER SCIENCE WITH SECOND MAJOR IN BUSINESS (PI)"
    )
    expect(second?.category).toBe("second-major")
    expect(second?.id).toContain(
      "computer-science-with-second-major-in-business"
    )

    const doubleDegree = matchProgrammeFromDegreeAudit(
      programmes,
      "DOUBLE DEGREE IN COMPUTER SCIENCE AND ECONOMICS"
    )
    expect(doubleDegree?.category).toBe("double-degree")

    const cnYang = matchProgrammeFromDegreeAudit(
      programmes,
      "CN YANG COMPUTER SCIENCE"
    )
    expect(cnYang?.category).toBe("cn-yang")

    const usp = matchProgrammeFromDegreeAudit(
      programmes,
      "USP COMPUTER SCIENCE"
    )
    expect(usp?.category).toBe("usp")

    const taisp = matchProgrammeFromDegreeAudit(
      programmes,
      "TAISP COMPUTER SCIENCE"
    )
    expect(taisp?.category).toBe("taisp")
  })

  it("returns undefined for blank input", () => {
    expect(matchProgrammeFromDegreeAudit(programmes, "")).toBeUndefined()
    expect(matchProgrammeFromDegreeAudit(programmes, "   ")).toBeUndefined()
  })
})

describe("saved programme selection", () => {
  function fakeStorage(initial: Record<string, string> = {}) {
    const values = new Map(Object.entries(initial))
    return {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        values.set(key, value)
      }),
      removeItem: vi.fn((key: string) => {
        values.delete(key)
      }),
      values
    }
  }

  it("round-trips a valid selection and dispatches the change event", () => {
    const store = fakeStorage()
    const dispatchEvent = vi.fn()
    vi.stubGlobal("localStorage", store)
    vi.stubGlobal("window", { dispatchEvent })

    expect(readSavedProgrammeSelection()).toBeNull()
    saveProgrammeSelection({
      cohort: "2026-2027",
      id: "single-major/computer-science-pi",
      noPhysics: true,
      name: "Computer Science (PI)",
      totalAu: 134,
      durationYears: 4
    })
    expect(store.setItem).toHaveBeenCalledWith(
      PROGRAMME_AU_STORAGE_KEY,
      JSON.stringify({
        cohort: "2026-2027",
        id: "single-major/computer-science-pi",
        noPhysics: true,
        name: "Computer Science (PI)",
        totalAu: 134,
        durationYears: 4
      })
    )
    expect(readSavedProgrammeSelection()).toEqual({
      cohort: "2026-2027",
      id: "single-major/computer-science-pi",
      noPhysics: true,
      name: "Computer Science (PI)",
      totalAu: 134,
      durationYears: 4
    })
    expect(dispatchEvent).toHaveBeenCalledTimes(1)
    expect(dispatchEvent.mock.calls[0][0].type).toBe(
      "ntumods:programme-au-change"
    )
    expect(dispatchEvent.mock.calls[0][0].detail).toEqual({
      cohort: "2026-2027",
      id: "single-major/computer-science-pi",
      noPhysics: true,
      name: "Computer Science (PI)",
      totalAu: 134,
      durationYears: 4
    })
  })

  it("clears the selection and ignores malformed saved values", () => {
    const dispatchEvent = vi.fn()
    const store = fakeStorage({ [PROGRAMME_AU_STORAGE_KEY]: "{bad json" })
    vi.stubGlobal("localStorage", store)
    vi.stubGlobal("window", { dispatchEvent })

    expect(readSavedProgrammeSelection()).toBeNull()
    store.values.set(PROGRAMME_AU_STORAGE_KEY, JSON.stringify({ id: "x" }))
    expect(readSavedProgrammeSelection()).toBeNull()

    saveProgrammeSelection(null)
    expect(store.removeItem).toHaveBeenCalledWith(PROGRAMME_AU_STORAGE_KEY)
    expect(readSavedProgrammeSelection()).toBeNull()
    expect(dispatchEvent.mock.calls[0][0].detail).toBeNull()
  })

  it("does nothing when storage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined)
    expect(readSavedProgrammeSelection()).toBeNull()
    expect(() => saveProgrammeSelection(null)).not.toThrow()
  })
})

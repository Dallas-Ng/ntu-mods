import { afterEach, describe, expect, it, vi } from "vitest"

import { cgpa, optimise } from "@/lib/fgo-optimise"
import { generateCombinations } from "@/lib/generate-timetable-combinations"
import { DEFAULT_GENERATION_CONFIG } from "@/lib/generation-config"
import { academicCalendarResult } from "@/lib/mcp/student-tools"
import { MCP_TOOLS } from "@/lib/mcp/tools"
import { getProgrammeAuCohort } from "@/lib/programme-au"
import type { McpDeps } from "@/lib/server/mcp/handlers"

import { exam, setup, slot } from "./fixtures"

const CS = "single-major/computer-science-pi"

const withIndexes = (byCode: Record<string, Record<string, Index[]>>) =>
  setup({
    getModuleIndexes: vi.fn(
      async (code: string) => byCode[code] ?? null
    ) as McpDeps["getModuleIndexes"]
  })

afterEach(() => vi.restoreAllMocks())

describe("plan_timetable", () => {
  const clashing = {
    AB1000: { "10001": [slot()], "10002": [slot({ day: 3 })] },
    AB1001: { "20001": [slot()] }
  }

  it("returns only clash-free options, each with a link", async () => {
    const { handlers } = withIndexes(clashing)
    const result = await handlers.plan_timetable({
      modules: [{ code: "ab1000" }, { code: "AB1001" }]
    })
    expect(result.found).toBe(1)
    expect(result.searchedEverything).toBe(true)
    expect(result.options[0].modules.map((m) => m.index)).toEqual([
      "10002",
      "20001"
    ])
    const link = new URL(result.options[0].link)
    expect(link.pathname).toBe("/share")
    expect(Object.fromEntries(link.searchParams)).toEqual({
      AB1000: "10002",
      AB1001: "20001"
    })
    expect(result.exams[0].date).toBe("23 November 2026")
  })

  it("reports exams that overlap", async () => {
    const at = (key: string) => ({ ...exam(key, "5 May 2027") })
    const { handlers } = setup({
      getModuleIndexes: vi.fn(
        async (code: string) =>
          (clashing as Record<string, Record<string, Index[]>>)[code] ?? null
      ),
      loadAsset: vi.fn(async (path: string) =>
        path.includes("/exams/")
          ? { AB1000: at("AB1000"), AB1001: at("AB1001") }
          : null
      )
    })
    const result = await handlers.plan_timetable({
      modules: [{ code: "AB1000" }, { code: "AB1001" }]
    })
    expect(result.examClashes).toEqual([
      { between: ["AB1000", "AB1001"], date: "5 May 2027" }
    ])
  })

  it("keeps a fixed index even when that leaves no option", async () => {
    const { handlers } = withIndexes(clashing)
    const result = await handlers.plan_timetable({
      modules: [{ code: "AB1000", index: "10001" }, { code: "AB1001" }]
    })
    expect(result).toMatchObject({ found: 0, options: [] })
  })

  it("keeps late classes unless the student sets an end time", async () => {
    const { handlers } = withIndexes({
      AB1000: { "10001": [slot({ time: "1930-2220" })] }
    })
    const modules = [{ code: "AB1000" }]
    expect((await handlers.plan_timetable({ modules })).found).toBe(1)
    const early = await handlers.plan_timetable({
      modules,
      config: { dayEndTime: 2200 }
    })
    expect(early.found).toBe(0)
  })

  it("names modules that are not offered, without a database read", async () => {
    const { handlers, deps } = withIndexes(clashing)
    await expect(
      handlers.plan_timetable({ modules: [{ code: "ZZ9999" }] })
    ).rejects.toThrow("ZZ9999")
    expect(deps.getModuleIndexes).not.toHaveBeenCalled()
  })

  it.each([
    [[{ code: "AB1000" }, { code: "ab1000" }], "once"],
    [[{ code: "AB1000", index: "9" }], "no index 9"],
    [[{ code: "AB1000", index: "constructor" }], "no index constructor"],
    [[], "1 to 10"]
  ])("rejects %j", async (modules, message) => {
    const { handlers } = withIndexes(clashing)
    await expect(handlers.plan_timetable({ modules })).rejects.toThrow(message)
  })

  it("stops an impossible search when the clock is frozen, as in Workers", () => {
    vi.spyOn(performance, "now").mockReturnValue(0)
    const keys = Array.from({ length: 10 }, (_, i) => `M${i}`)
    // Free choices everywhere except the last two, which always clash.
    const all = Object.fromEntries(
      keys.map((key, i) => [
        key,
        i >= 8
          ? { a: [slot({ day: 6 })] }
          : Object.fromEntries(
              Array.from({ length: 5 }, (_, d) => [
                String(d),
                [
                  slot({
                    day: d + 1,
                    time: `${String(8 + i).padStart(2, "0")}00-${String(8 + i).padStart(2, "0")}50`
                  })
                ]
              ])
            )
      ])
    )
    const result = generateCombinations(keys, all, DEFAULT_GENERATION_CONFIG, {
      maxSteps: 1000
    })
    expect(result).toMatchObject({ combinations: [], truncated: true })
  })
})

describe("plan_timetable limits", () => {
  it("rejects a config list long enough to slow every search step", async () => {
    const { handlers } = setup()
    await expect(
      handlers.plan_timetable({
        modules: [{ code: "AB1000" }],
        config: {
          blacklistedTimeslots: Array.from({ length: 21 }, () => ({
            day: 1,
            startTime: 800,
            endTime: 900
          }))
        }
      })
    ).rejects.toThrow("at most 20")
  })

  it("stops itself on a frozen clock and says so", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0)
    // At most one class fits a day, so ten modules never fit in seven days.
    const codes = Array.from({ length: 10 }, (_, i) => `AB10${10 + i}`)
    const hour = (i: number) => String(8 + i).padStart(2, "0")
    const { handlers } = setup({
      getKnownCodes: vi.fn(async () => new Set(codes)),
      getModuleIndexes: vi.fn(async (code: string) =>
        Object.fromEntries(
          [1, 2, 3, 4, 5, 6, 7].map((day) => [
            `1000${day}`,
            [
              slot({
                day,
                time: `${hour(codes.indexOf(code))}00-${hour(codes.indexOf(code))}50`
              })
            ]
          ])
        )
      )
    })
    const result = await handlers.plan_timetable({
      modules: codes.map((code) => ({ code })),
      config: { maxDailyHours: 1.5 }
    })
    expect(result).toMatchObject({ found: 0, searchedEverything: false })
    expect(result.note).toContain("stopped")
  })
})

describe("programme tools", () => {
  it("accepts every id, and the full name of an ordinary degree", () => {
    const { handlers } = setup()
    const { inputSchema } = MCP_TOOLS.find(
      (t) => t.name === "check_degree_progress"
    )!
    const { maxLength } = (
      inputSchema as unknown as {
        properties: { programme: { maxLength: number } }
      }
    ).properties.programme
    const done = {
      coreCompleted: 0,
      majorPeCompleted: 0,
      iccCompleted: 0,
      bdeCompleted: 0
    }
    const published = getProgrammeAuCohort().programmes.filter(
      (p) => !p.flags.isTbc
    )
    for (const p of published) {
      expect(p.id.length).toBeLessThanOrEqual(maxLength)
      const result = handlers.check_degree_progress({
        programme: p.id,
        ...done
      })
      expect(result.programme.id).toBe(p.id)
    }
    expect(
      handlers.check_degree_progress({
        programme: "Computer Science (PI)",
        ...done
      }).programme.id
    ).toBe(CS)
  })

  it("lists ids when a name is ambiguous", () => {
    const { handlers } = setup()
    expect(() =>
      handlers.check_degree_progress({ programme: "computer science" })
    ).toThrow(CS)
  })

  it("does not let extra AU in one bucket clear another", () => {
    const { handlers } = setup()
    const result = handlers.check_degree_progress({
      programme: CS,
      coreCompleted: 300,
      majorPeCompleted: 0,
      iccCompleted: 0,
      bdeCompleted: 0
    })
    const { totals } = handlers.get_programme_au({ id: CS }).programmes[0]
    expect(result.buckets[0].remaining).toBe(0)
    expect(result.remaining).toBe(totals.majorPe + totals.icc + totals.bde)
  })
})

describe("get_academic_calendar", () => {
  it("says which teaching week it is in Singapore", () => {
    const result = academicCalendarResult(new Date("2027-01-20T04:00:00Z"))
    expect(result.today).toBe("2027-01-20")
    expect(result.now.headline).toContain("Week")
    expect(result.semesters.length).toBeGreaterThan(0)
  })
})

describe("grade tools", () => {
  it("uses FGO on a failed module, as the website does", async () => {
    const { handlers } = setup()
    const result = await handlers.optimise_fgo({
      quota: 24,
      usedCoreAu: 0,
      usedBdeAu: 0,
      modules: [
        { au: 3, gradePoints: 0, bde: false, eligible: true },
        { au: 3, gradePoints: 5, bde: false, eligible: true }
      ]
    })
    expect(result).toMatchObject({
      selectedModulePositions: [1],
      projectedCgpa: 5
    })
  })

  it("accepts no free text that could identify a student", () => {
    const schema = MCP_TOOLS.find((t) => t.name === "optimise_fgo")!
      .inputSchema as unknown as {
      properties: {
        modules: {
          items: { properties: object; additionalProperties: boolean }
        }
      }
    }
    const { items } = schema.properties.modules
    expect(items.additionalProperties).toBe(false)
    expect(Object.keys(items.properties).sort()).toEqual([
      "au",
      "bde",
      "eligible",
      "gradePoints"
    ])
  })

  it("matches the worked example in the FGO guide", () => {
    const rows: [au: number, gp: number, bde: boolean][] = [
      [4, 4, false],
      [3, 2, false],
      [3, 1.5, false],
      [4, 5, false],
      [3, 3.5, false],
      [3, 2.5, true],
      [3, 4.5, true],
      [4, 2.5, false]
    ]
    const mods = rows.map(([au, gp], i) => ({
      id: "ABCDEFGH"[i],
      au,
      gp,
      status: "graded" as const,
      locked: false,
      code: "",
      name: "",
      term: "",
      grade: ""
    }))
    const bde = new Set(["F", "G"])
    const picks = optimise(mods, { quota: 24, bde })
    expect([...picks].sort()).toEqual(["B", "C", "F", "H"])
    expect(cgpa(mods).toFixed(2)).toBe("3.26")
    expect(cgpa(mods, picks).toFixed(2)).toBe("4.29")
  })
})

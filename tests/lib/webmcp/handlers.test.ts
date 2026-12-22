import { useBoundState } from "@/state/bound.state"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { latestSemester, latestYear } from "@/lib/semesters"
import { webMcpHandlers } from "@/lib/webmcp/handlers"

// The store persists to localStorage, which Node does not have. It only sets
// up persistence when `window` exists; without it zustand warns on every set.
// A `window` also makes consent.ts resolve the visitor's region on import, so
// the session already holds an answer (no fetch) and `window` can take the
// event it dispatches.
vi.hoisted(() => {
  const memory = (entries: [string, string][] = []) => {
    const data = new Map(entries)
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k)
    }
  }
  Object.assign(globalThis, {
    window: new EventTarget(),
    localStorage: memory(),
    sessionStorage: memory([["ntumods-consent-default", "0"]])
  })
})

// Handlers may throw before returning a promise; the registered tool wrapper
// awaits them inside a try, so tests call them the same way.
const h = Object.fromEntries(
  Object.entries(webMcpHandlers).map(([name, fn]) => [
    name,
    async (args: Record<string, unknown>) => fn(args)
  ])
) as Record<
  keyof typeof webMcpHandlers,
  (a: Record<string, unknown>) => Promise<unknown>
>

const slot = (key: string, day: number, time: string): Index => ({
  key,
  type: "LEC",
  group: "LE",
  day,
  time,
  venue: "LT1",
  remarks: "Teaching Wk1-13",
  duration: 4
})

const modules = [
  { code: "AA1001", title: "Alpha", au: "3.0", isCurrentSemester: true },
  { code: "BB1002", title: "Beta", au: "3.0", isCurrentSemester: true },
  { code: "CC1003", title: "Gamma", au: "4.0", isCurrentSemester: true }
]

// AA1001 has one index. BB1002 has a clashing one and a free one.
const indexes = {
  AA1001: { "100": [slot("100", 1, "0900-1100")] },
  BB1002: {
    "200": [slot("200", 1, "1000-1200")],
    "201": [slot("201", 2, "1000-1200")]
  },
  CC1003: { "300": [slot("300", 3, "0900-1000")] }
}

const vacancies = {
  semester: `${latestYear}_${latestSemester}`,
  mode: "registration",
  intervalMinutes: 10,
  courses: { AA1001: { at: 1_790_000_000_000, indexes: { "100": [5, 2] } } }
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/modules.json")) return Response.json({ modules })
      if (url.endsWith(`/indexes/${latestYear}_${latestSemester}.json`))
        return Response.json(indexes)
      if (url.endsWith("/api/vacancies")) return Response.json(vacancies)
      if (url.includes("/exams/")) return Response.json({})
      return new Response("{}", { status: 404 })
    })
  )
  useBoundState.getState().resetTimetables()
})

describe("timetable tools", () => {
  it("keeps edits made while module data is loading", async () => {
    let releaseModules!: (response: Response) => void
    const modulesResponse = new Promise<Response>((resolve) => {
      releaseModules = resolve
    })
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.endsWith("/modules.json")) return modulesResponse
        return Promise.resolve(Response.json(indexes))
      })
    )

    const pending = h.add_module_to_timetable({ code: "BB1002" })
    useBoundState.getState().updateTimetable({ AA1001: "100" }, 0)
    releaseModules(Response.json({ modules }))

    const result = (await pending) as { index: string; clashesWith: string[] }
    expect(result.index).toBe("201")
    expect(result.clashesWith).toEqual([])
    expect(useBoundState.getState().timetables[0]).toEqual({
      AA1001: "100",
      BB1002: "201"
    })
  })

  it("picks a non-clashing index when none is given", async () => {
    await h.add_module_to_timetable({ code: "aa1001" })
    const result = (await h.add_module_to_timetable({ code: "BB1002" })) as {
      index: string
      clashesWith: string[]
    }
    expect(result.index).toBe("201")
    expect(result.clashesWith).toEqual([])
  })

  it("reports a clash when the agent forces a clashing index", async () => {
    await h.add_module_to_timetable({ code: "AA1001" })
    const result = (await h.add_module_to_timetable({
      code: "BB1002",
      index: "200"
    })) as { clashesWith: string[] }
    expect(result.clashesWith).toEqual(["AA1001"])

    const plan = (await h.get_timetable({})) as {
      classClashes: { between: string[] }[]
      totalAu: number
    }
    expect(plan.classClashes).toHaveLength(1)
    expect(plan.totalAu).toBe(6)
  })

  it("rejects unknown indexes and modules not offered this semester", async () => {
    await expect(
      h.add_module_to_timetable({ code: "AA1001", index: "999" })
    ).rejects.toThrow(/no index 999/)
    await expect(h.add_module_to_timetable({ code: "ZZ9999" })).rejects.toThrow(
      /No module ZZ9999/
    )
    await expect(h.add_module_to_timetable({ code: "!!" })).rejects.toThrow(
      /not a valid module code/
    )
  })

  it("lists which indexes of a module fit around the plan", async () => {
    await h.add_module_to_timetable({ code: "AA1001" })
    const result = (await h.find_compatible_indexes({ code: "BB1002" })) as {
      fitting: number
      indexes: { index: string; fits: boolean }[]
    }
    expect(result.fitting).toBe(1)
    expect(result.indexes.find((i) => i.index === "200")?.fits).toBe(false)
  })

  it("imports several modules and reports the ones it skipped", async () => {
    const result = (await h.import_modules({
      codes: ["AA1001", "ZZ9999", "CC1003"]
    })) as { added: unknown[]; skipped: { code: string }[] }
    expect(result.added).toHaveLength(2)
    expect(result.skipped.map((s) => s.code)).toEqual(["ZZ9999"])
  })

  it("keeps plans separate", async () => {
    await h.add_module_to_timetable({ code: "AA1001", plan: 2 })
    expect(useBoundState.getState().timetables[1]).toEqual({ AA1001: "100" })
    expect(useBoundState.getState().timetables[0]).toEqual({})
    await expect(h.get_timetable({ plan: 9 })).rejects.toThrow(
      /between 1 and 5/
    )
  })

  it("asks the user before clearing a plan, and respects a refusal", async () => {
    await h.add_module_to_timetable({ code: "AA1001" })
    vi.stubGlobal("window", { confirm: () => false })
    await expect(h.clear_plan({})).rejects.toThrow(/declined/)
    expect(useBoundState.getState().timetables[0]).toEqual({ AA1001: "100" })

    vi.stubGlobal("window", { confirm: () => true })
    await h.clear_plan({})
    expect(useBoundState.getState().timetables[0]).toEqual({})
  })

  it("adds and removes a custom block and clash-checks it", async () => {
    await h.add_module_to_timetable({ code: "AA1001" })
    const created = (await h.add_custom_block({
      name: "Gym",
      sessions: [{ day: 1, startTime: 930, endTime: 1030 }]
    })) as { id: string }
    const plan = (await h.get_timetable({})) as {
      customBlocks: { id: string }[]
      classClashes: unknown[]
    }
    expect(plan.customBlocks[0].id).toBe(created.id)
    expect(plan.classClashes).toHaveLength(1)

    await h.remove_custom_block({ id: created.id })
    expect(useBoundState.getState().customCourses[0]).toEqual([])
    await expect(
      h.add_custom_block({
        name: "Bad",
        sessions: [{ day: 1, startTime: 1100, endTime: 1000 }]
      })
    ).rejects.toThrow(/later endTime/)
  })

  it("generates a clash-free option and applies it on request", async () => {
    await h.import_modules({ codes: ["AA1001", "BB1002"] })
    const result = (await h.generate_timetables({ apply: 1 })) as {
      found: number
      appliedIndexes: Record<string, string>
      options: { indexes: Record<string, string> }[]
    }
    expect(result.found).toBeGreaterThan(0)
    expect(result.options[0].indexes.BB1002).toBe("201")
    expect(result.appliedIndexes.BB1002).toBe("201")
    expect(useBoundState.getState().timetables[0].BB1002).toBe("201")
  })

  it("round-trips a plan through a share link", async () => {
    vi.stubGlobal("location", { origin: "https://ntumods.com" })
    await h.add_module_to_timetable({ code: "AA1001" })
    const { link } = (await h.get_share_link({})) as { link: string }
    expect(link).toContain("https://ntumods.com/share?")
    await h.load_shared_timetable({ link, plan: 3 })
    expect(useBoundState.getState().timetables[2]).toEqual({ AA1001: "100" })
  })

  it("exports the plan as a calendar", async () => {
    await h.add_module_to_timetable({ code: "AA1001" })
    const ics = (await h.export_calendar_ics({})) as string
    expect(ics).toContain("BEGIN:VCALENDAR")
    expect(ics).toContain("[AA1001]")
  })
})

describe("grade tools", () => {
  it("optimises FGO using available quota and retains ineligible grades", async () => {
    const result = await h.optimise_fgo({
      quota: 21,
      usedCoreAu: 12,
      usedBdeAu: 6,
      modules: [
        { au: 3, gradePoints: 1, eligible: true, bde: false },
        { au: 3, gradePoints: 2, eligible: true, bde: true },
        { au: 3, gradePoints: 5, eligible: false, bde: false }
      ]
    })
    expect(result).toMatchObject({
      selectedModulePositions: [2],
      projectedCgpa: 3,
      quotaUsedAfter: { total: 21, core: 12 }
    })
  })

  it("reports which honours classes are reachable", async () => {
    const result = (await h.calculate_cgpa_targets({
      currentCgpa: 4.0,
      auCompleted: 90,
      auRemaining: 30
    })) as { bands: { class: string; status: string }[] }
    const status = Object.fromEntries(
      result.bands.map((b) => [b.class, b.status])
    )
    expect(status["Honours"]).toBe("secured")
    expect(status["Distinction"]).toBe("possible")
    expect(status["Highest Distinction"]).toBe("out of reach")
  })

  it("projects a CGPA from a letter grade", async () => {
    const result = (await h.project_cgpa({
      currentCgpa: 4.0,
      auCompleted: 60,
      auRemaining: 60,
      grade: "A"
    })) as { projectedCgpa: number; honoursClass: string }
    expect(result.projectedCgpa).toBe(4.5)
    expect(result.honoursClass).toBe("Highest Distinction")
  })

  it("rejects nonsense input", async () => {
    await expect(
      h.calculate_cgpa_targets({
        currentCgpa: 9,
        auCompleted: 1,
        auRemaining: 1
      })
    ).rejects.toThrow(/currentCgpa/)
  })
})

describe("data tools", () => {
  it("searches modules by text", async () => {
    const result = (await h.search_modules({ query: "bet" })) as {
      modules: { code: string }[]
    }
    expect(result.modules.map((m) => m.code)).toEqual(["BB1002"])
  })

  it("never fetches the search file for a code query", async () => {
    vi.resetModules()
    // A stored choice stops the analytics consent lookup on re-import.
    localStorage.setItem("ntumods-consent", "denied")
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.endsWith("/modules.json")) return Response.json({ modules })
      return new Response("{}", { status: 404 })
    })
    vi.stubGlobal("fetch", fetchSpy)
    const { webMcpHandlers: fresh } = await import("@/lib/webmcp/handlers")
    const result = (await fresh.search_modules({ query: "AA1001" })) as {
      modules: { code: string }[]
    }
    expect(result.modules.map((m) => m.code)).toEqual(["AA1001"])
    const searchCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/search/")
    )
    expect(searchCalls).toHaveLength(0)
    localStorage.removeItem("ntumods-consent")
  })

  it("fetches the search file once for a non-code query", async () => {
    vi.resetModules()
    localStorage.setItem("ntumods-consent", "denied")
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.endsWith("/modules.json")) return Response.json({ modules })
      if (url.includes("/search/"))
        return Response.json({
          semester: `${latestYear}_${latestSemester}`,
          modules: { BB1002: ["Beta", "A study of film and cinema."] }
        })
      return new Response("{}", { status: 404 })
    })
    vi.stubGlobal("fetch", fetchSpy)
    const { webMcpHandlers: fresh } = await import("@/lib/webmcp/handlers")

    const result = (await fresh.search_modules({ query: "film" })) as {
      modules: { code: string }[]
    }
    expect(result.modules.map((m) => m.code)).toEqual(["BB1002"])

    await fresh.search_modules({ query: "cinema" })
    const searchCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).includes("/search/")
    )
    expect(searchCalls).toHaveLength(1)
    localStorage.removeItem("ntumods-consent")
  })

  it("clamps the search limit to 1..100", async () => {
    const codes = async (limit: unknown) =>
      (
        (await h.search_modules({ limit })) as {
          modules: { code: string }[]
        }
      ).modules.map((m) => m.code)

    expect(await codes(-1)).toEqual(["AA1001", "BB1002", "CC1003"])
    expect(await codes(0)).toEqual(["AA1001", "BB1002", "CC1003"])
    expect(await codes(1_000_000)).toEqual(["AA1001", "BB1002", "CC1003"])
  })

  it("caps the search query at 200 characters", async () => {
    vi.resetModules()
    localStorage.setItem("ntumods-consent", "denied")
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.endsWith("/modules.json")) return Response.json({ modules })
      if (url.includes("/search/"))
        return Response.json({
          semester: `${latestYear}_${latestSemester}`,
          modules: { BB1002: ["Beta", "x".repeat(200)] }
        })
      return new Response("{}", { status: 404 })
    })
    vi.stubGlobal("fetch", fetchSpy)
    const { webMcpHandlers: fresh } = await import("@/lib/webmcp/handlers")

    const result = (await fresh.search_modules({ query: "x".repeat(250) })) as {
      modules: { code: string }[]
    }
    expect(result.modules.map((m) => m.code)).toEqual(["BB1002"])
    localStorage.removeItem("ntumods-consent")
  })

  it("rejects an unknown topic", async () => {
    await expect(h.search_modules({ topic: "everything" })).rejects.toThrow(
      /topic/
    )
  })

  it("rejects a half-specified semester", async () => {
    await expect(
      h.get_module_indexes({ code: "AA1001", year: "2025" })
    ).rejects.toThrow(/both year and semester/)
  })

  it("returns vacancy counts with the refresh note", async () => {
    const result = (await h.get_vacancies({ code: "aa1001" })) as {
      code: string
      semester: string
      available: boolean
      updatedAt: string
      refresh: string
      indexes: { index: string; vacancies: number; waitlist: number }[]
    }
    expect(result).toMatchObject({
      code: "AA1001",
      semester: `${latestYear}_${latestSemester}`,
      available: true,
      updatedAt: new Date(1_790_000_000_000).toISOString(),
      indexes: [{ index: "100", vacancies: 5, waitlist: 2 }]
    })
    expect(result.refresh).toContain("STARS has the final say")
  })

  it("returns a structured not-found result for missing vacancies, exams, indexes and modules", async () => {
    expect(await h.get_vacancies({ code: "BB1002" })).toMatchObject({
      code: "BB1002",
      available: false,
      updatedAt: null,
      indexes: [],
      note: expect.stringContaining("no vacancy data")
    })
    expect(await h.get_exam({ code: "AA1001" })).toMatchObject({
      code: "AA1001",
      hasExam: false,
      venue: "not published in this data",
      note: expect.stringContaining("no exam listed")
    })
    expect(await h.get_module_indexes({ code: "ZZ9999" })).toMatchObject({
      code: "ZZ9999",
      offered: false,
      indexCount: 0,
      indexes: [],
      note: expect.stringContaining("no indexes")
    })
    expect(await h.get_module({ code: "ZZ9999" })).toMatchObject({
      code: "ZZ9999",
      found: false,
      note: expect.stringContaining("No module ZZ9999")
    })
  })

  it("maps category BDE to GLOAD in search_modules", async () => {
    vi.resetModules()
    localStorage.setItem("ntumods-consent", "denied")
    const bdeModules = [
      {
        code: "AA1001",
        title: "Alpha",
        au: "3.0",
        categories: ["GLOAD"],
        isCurrentSemester: true
      },
      {
        code: "BB1002",
        title: "Beta",
        au: "3.0",
        categories: ["CORE"],
        isCurrentSemester: true
      }
    ]
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/modules.json"))
          return Response.json({ modules: bdeModules })
        return new Response("{}", { status: 404 })
      })
    )
    const { webMcpHandlers: fresh } = await import("@/lib/webmcp/handlers")
    const result = (await fresh.search_modules({ category: "BDE" })) as {
      modules: { code: string }[]
    }
    expect(result.modules.map((m) => m.code)).toEqual(["AA1001"])
    localStorage.removeItem("ntumods-consent")
  })

  it("only navigates to pages of this site", async () => {
    await expect(h.navigate_to({ path: "//evil.example" })).rejects.toThrow()
    await expect(h.navigate_to({ path: "/admin" })).rejects.toThrow()
  })
})

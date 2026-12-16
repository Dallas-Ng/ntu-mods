import { describe, expect, it, vi } from "vitest"

import { latestSemester, latestYear } from "@/lib/semesters"
import { ToolError } from "@/lib/webmcp/core"

import { exam, LATEST, modules, setup, snapshot, vacancyFeed } from "./fixtures"

describe("list_semesters", () => {
  it("names the latest semester as current", () => {
    const { handlers } = setup()
    const result = handlers.list_semesters()
    expect(result.current).toBe(`${latestYear};${latestSemester}`)
    expect(result.semesters[0].code).toBe(result.current)
  })
})

describe("search_modules", () => {
  it("never returns more than 100 rows but counts every match", async () => {
    const { handlers } = setup()
    const result = await handlers.search_modules({
      query: "algebra",
      limit: 5000
    })
    expect(result.total).toBe(150)
    expect(result.shown).toBe(100)
    expect(result.modules).toHaveLength(100)
  })

  it("filters by AU and links to the site", async () => {
    const { handlers } = setup()
    const result = await handlers.search_modules({ au: 4 })
    expect(result.modules.map((m) => m.code)).toEqual(["AB1000"])
    expect(result.modules[0].url).toBe("https://ntumods.com/mods/AB1000")
  })

  it("rejects a long query", async () => {
    const { handlers } = setup()
    await expect(
      handlers.search_modules({ query: "x".repeat(101) })
    ).rejects.toThrow(ToolError)
  })

  it("answers intent questions with labels, topics and the BDE flag", async () => {
    const intentModules = [
      {
        code: "DP2001",
        title: "Digital Photography",
        au: "3.0",
        faculty: "ADM",
        categories: ["GLOAD"],
        noExam: true,
        noPrerequisites: true,
        isCurrentSemester: true
      },
      {
        code: "DP2002",
        title: "Film Production",
        au: "3.0",
        faculty: "ADM",
        categories: ["GLOAD"],
        noExam: true,
        notOfferedAsBde: true,
        isCurrentSemester: true
      },
      {
        code: "AB1000",
        title: "Algebra",
        au: "3.0",
        faculty: "CSC",
        categories: ["CORE"],
        noExam: true,
        isCurrentSemester: true
      }
    ]
    const intentSearch = {
      semester: LATEST,
      modules: {
        DP2001: ["Digital Photography", "A study of film and cinema."],
        DP2002: ["Film Production", "Film making in practice."],
        AB1000: ["Algebra", "Linear algebra."]
      }
    }
    const loadAsset = vi.fn(async (path: string): Promise<unknown> => {
      if (path.endsWith("/modules.json")) return { modules: intentModules }
      if (path.includes("/search/")) return intentSearch
      return null
    })
    const { handlers } = setup({ loadAsset })
    const result = await handlers.search_modules({
      category: "GLOAD",
      noExam: true,
      query: "film"
    })
    expect(result.modules.map((m) => m.code)).toEqual(["DP2001"])
    expect(result.modules[0]).toMatchObject({
      labels: ["noExam", "noPrerequisites"],
      isBde: true
    })
  })

  it("loads the search file only when the query is not code-shaped", async () => {
    const searchPaths: string[] = []
    const loadAsset = vi.fn(async (path: string): Promise<unknown> => {
      if (path.includes("/search/")) {
        searchPaths.push(path)
        return {
          semester: LATEST,
          modules: { AB1000: ["Algebra 0", "Algebra and matrices."] }
        }
      }
      return { modules }
    })
    const { handlers } = setup({ loadAsset })
    await handlers.search_modules({ query: "AB1000" })
    await handlers.search_modules({ query: "cz20" })
    expect(searchPaths).toHaveLength(0)

    const byDescription = await handlers.search_modules({ query: "matrices" })
    expect(byDescription.modules.map((m) => m.code)).toEqual(["AB1000"])
    expect(searchPaths).toHaveLength(1)

    await handlers.search_modules({ query: "film" })
    expect(searchPaths).toHaveLength(1)
  })

  it("loads the search file for a topic even with no query", async () => {
    let searchPaths = 0
    const loadAsset = vi.fn(async (path: string): Promise<unknown> => {
      if (path.includes("/search/")) {
        searchPaths++
        return { semester: LATEST, modules: {} }
      }
      return { modules }
    })
    const { handlers } = setup({ loadAsset })
    await handlers.search_modules({ topic: "film" })
    expect(searchPaths).toBe(1)
  })

  it("degrades to code and title search when descriptions fail to load", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const loadAsset = vi.fn(async (path: string): Promise<unknown> => {
      if (path.includes("/search/")) throw new Error("search asset down")
      return { modules }
    })
    const { handlers } = setup({ loadAsset })
    const result = await handlers.search_modules({ query: "Algebra 0" })
    expect(result.modules.map((m) => m.code)).toContain("AB1000")
    expect(spy).toHaveBeenCalledWith(
      "[mcp] search descriptions unavailable",
      expect.any(Error)
    )
  })
})

describe("get_module", () => {
  it("returns the REST record shape", async () => {
    const { handlers } = setup()
    expect(await handlers.get_module({ code: "ab1000" })).toMatchObject({
      code: "AB1000",
      title: "Algebra AB1000",
      au: 3,
      latestOffering: { indexCount: 1 },
      url: "https://ntumods.com/mods/AB1000"
    })
  })

  it("returns a structured not-found result for an unknown module code", async () => {
    const { handlers } = setup()
    expect(await handlers.get_module({ code: "ZZ9999" })).toEqual({
      code: "ZZ9999",
      found: false,
      note: "No module ZZ9999 exists in the NTU data. Use search_modules to find related codes."
    })
  })

  it("returns a structured not-found result when the snapshot is null", async () => {
    const { handlers } = setup({
      getLatestModuleSnapshot: vi.fn(async () => null)
    })
    expect(await handlers.get_module({ code: "AB1000" })).toEqual({
      code: "AB1000",
      found: false,
      note: "No module AB1000 exists in the NTU data. Use search_modules to find related codes."
    })
  })

  it("turns a persistent database failure into a tool error after one retry", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const read = vi.fn(async () => {
      throw new Error("D1 down")
    })
    const { handlers } = setup({ getLatestModuleSnapshot: read })
    await expect(handlers.get_module({ code: "AB1000" })).rejects.toThrow(
      ToolError
    )
    expect(read).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenCalledWith(
      "[mcp] database read failed",
      expect.any(Error)
    )
  })

  it("retries a transient database failure once and succeeds", async () => {
    let calls = 0
    const read = vi.fn(async (code: string) => {
      if (++calls === 1) throw new Error("transient D1")
      return snapshot(code)
    })
    const { handlers } = setup({ getLatestModuleSnapshot: read })
    const result = await handlers.get_module({ code: "AB1000" })
    expect(result).toMatchObject({ code: "AB1000", title: "Algebra AB1000" })
    expect(read).toHaveBeenCalledTimes(2)
  })
})

describe("get_module_indexes", () => {
  it("returns the latest offering by default", async () => {
    const { handlers } = setup()
    const first = await handlers.get_module_indexes({ code: "AB1000" })
    expect(first.indexCount).toBe(2)
    expect(first.indexes[0].slots[0]).toMatchObject({
      day: "Tue",
      venue: "LT1"
    })
  })

  it("returns indexes for the requested historical offering", async () => {
    const { handlers } = setup()
    const result = await handlers.get_module_indexes({
      code: "AB1000",
      year: "2025",
      semester: "1"
    })
    expect(result.indexes[0].index).toBe("20001")
  })

  it("serves latest indexes from cached per-module D1 reads, not the static indexes file", async () => {
    const { deps, handlers } = setup()
    const result = await handlers.get_module_indexes({ code: "AB1000" })
    expect(result.indexCount).toBe(2)
    expect(deps.getModuleIndexes).toHaveBeenCalledWith(
      "AB1000",
      latestYear,
      latestSemester
    )
    expect(deps.cache.get).toHaveBeenCalledWith(
      `https://ntumods.com/mcp-cache/dev/indexes/AB1000/${LATEST}`
    )
    expect(deps.cache.put).toHaveBeenCalledWith(
      `https://ntumods.com/mcp-cache/dev/indexes/AB1000/${LATEST}`,
      { value: expect.objectContaining({ "10001": expect.any(Array) }) }
    )
    expect(deps.loadAsset).not.toHaveBeenCalledWith(
      expect.stringContaining("/data/api/indexes/")
    )
  })

  it("rejects an unknown semester", async () => {
    const { handlers } = setup()
    await expect(
      handlers.get_module_indexes({
        code: "AB1000",
        year: "2026",
        semester: "9"
      })
    ).rejects.toThrow(ToolError)
  })

  it("returns a structured not-offered result for an unknown module code", async () => {
    const { handlers } = setup()
    expect(await handlers.get_module_indexes({ code: "ZZ9999" })).toEqual({
      code: "ZZ9999",
      semester: LATEST.replace("_", ";"),
      offered: false,
      indexCount: 0,
      indexes: [],
      note: "No module ZZ9999 exists in the NTU data. Use search_modules to find related codes."
    })
  })

  it("returns a structured not-offered result for a module with no indexes", async () => {
    const { handlers } = setup()
    expect(await handlers.get_module_indexes({ code: "AB1001" })).toEqual({
      code: "AB1001",
      semester: LATEST.replace("_", ";"),
      offered: false,
      indexCount: 0,
      indexes: [],
      note: `AB1001 has no indexes in ${LATEST.replace("_", ";")}.`
    })
  })
})

describe("get_vacancies", () => {
  it("returns one module's index vacancies with the refresh note", async () => {
    const { handlers } = setup()
    expect(await handlers.get_vacancies({ code: "ab1000" })).toEqual({
      code: "AB1000",
      semester: LATEST,
      available: true,
      updatedAt: new Date(1_790_000_000_000).toISOString(),
      refresh: expect.stringContaining("STARS has the final say"),
      indexes: [{ index: "10001", vacancies: 22, waitlist: 0 }]
    })
  })

  it("returns a structured unavailable result when the feed has no data for the code", async () => {
    const { handlers } = setup()
    expect(await handlers.get_vacancies({ code: "AB1001" })).toEqual({
      code: "AB1001",
      semester: LATEST,
      available: false,
      updatedAt: null,
      refresh: expect.stringContaining("STARS has the final say"),
      indexes: [],
      note: `AB1001 has no vacancy data for ${LATEST}.`
    })
  })

  it("returns a structured unavailable result before the first sweep", async () => {
    const { handlers } = setup({
      getVacancyFeed: vi.fn(async () => ({
        ...vacancyFeed,
        semester: null,
        courses: {}
      }))
    })
    expect(await handlers.get_vacancies({ code: "AB1000" })).toEqual({
      code: "AB1000",
      semester: null,
      available: false,
      updatedAt: null,
      refresh: expect.stringContaining("STARS has the final say"),
      indexes: [],
      note: "No vacancy data is currently available."
    })
  })

  it("retries a transient vacancy read and succeeds", async () => {
    let calls = 0
    const read = vi.fn(async () => {
      if (++calls === 1) throw new Error("transient D1")
      return vacancyFeed
    })
    const { handlers } = setup({ getVacancyFeed: read })
    const result = await handlers.get_vacancies({ code: "AB1000" })
    expect(result).toMatchObject({ code: "AB1000", available: true })
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("turns a persistent vacancy read failure into a tool error after one retry", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const read = vi.fn(async (): Promise<typeof vacancyFeed> => {
      throw new Error("D1 down")
    })
    const { handlers } = setup({ getVacancyFeed: read })
    await expect(handlers.get_vacancies({ code: "AB1000" })).rejects.toThrow(
      ToolError
    )
    expect(read).toHaveBeenCalledTimes(2)
    expect(spy).toHaveBeenCalledWith(
      "[mcp] vacancy read failed",
      expect.any(Error)
    )
  })
})

describe("get_exam and list_exams", () => {
  it("returns an exam with a note that venues are not published", async () => {
    const { handlers } = setup()
    expect(await handlers.get_exam({ code: "ab1000" })).toMatchObject({
      code: "AB1000",
      semester: LATEST.replace("_", ";"),
      hasExam: true,
      date: "23 November 2026",
      venue: "not published in this data"
    })
  })

  it("returns a structured no-exam result when a module has no exam", async () => {
    const { handlers } = setup()
    expect(await handlers.get_exam({ code: "AB1002" })).toEqual({
      code: "AB1002",
      semester: LATEST.replace("_", ";"),
      hasExam: false,
      venue: "not published in this data",
      note: `AB1002 has no exam listed for ${LATEST.replace("_", ";")}.`
    })
  })

  it("matches an ISO date against the written exam date", async () => {
    const { handlers } = setup()
    const result = await handlers.list_exams({ date: "2026-11-24" })
    expect(result.exams.map((e) => e.key)).toEqual(["AB1001"])
  })

  it("filters by text and caps the limit at 200", async () => {
    const big = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [
        `E${i}`,
        exam(`E${i}`, "1 May 2026")
      ])
    )
    const { handlers } = setup({
      loadAsset: vi.fn(async () => big)
    })
    const result = await handlers.list_exams({ limit: 9999 })
    expect(result.total).toBe(300)
    expect(result.exams).toHaveLength(200)
  })

  it("treats a semester with no exam file as empty", async () => {
    const { handlers } = setup()
    const result = await handlers.list_exams({ year: "2025", semester: "1" })
    expect(result).toMatchObject({ total: 0, exams: [] })
  })
})

describe("file memoisation", () => {
  it("retries after a failed load instead of remembering the failure", async () => {
    let calls = 0
    const { handlers } = setup({
      loadAsset: vi.fn(async () => {
        if (++calls === 1) throw new Error("network")
        return { modules }
      })
    })
    await expect(handlers.search_modules({})).rejects.toThrow("network")
    expect((await handlers.search_modules({})).total).toBe(150)
  })

  it("does not permanently memoise null for required assets", async () => {
    let calls = 0
    const { handlers } = setup({
      loadAsset: vi.fn(async (path: string): Promise<unknown> => {
        if (path === "/data/api/modules.json") {
          if (++calls === 1) return null
          return { modules }
        }
        return null
      })
    })
    await expect(handlers.search_modules({})).rejects.toThrow(ToolError)
    expect((await handlers.search_modules({})).total).toBe(150)
    expect(calls).toBe(2)
  })
})

describe("D1 result caching", () => {
  it("keys cache entries by the data version and falls back to dev", async () => {
    const { deps, handlers } = setup({
      loadAsset: vi.fn(async (path: string) =>
        path === "/data-version.json" ? { version: "abc123" } : null
      )
    })
    await handlers.get_module({ code: "AB1000" })
    expect(deps.cache.get).toHaveBeenCalledWith(
      "https://ntumods.com/mcp-cache/abc123/module/AB1000"
    )

    const fallback = setup()
    await fallback.handlers.get_module({ code: "AB1000" })
    expect(fallback.deps.cache.get).toHaveBeenCalledWith(
      "https://ntumods.com/mcp-cache/dev/module/AB1000"
    )
  })

  it("misses old entries when the data version changes", async () => {
    const store = new Map<string, unknown>()
    const cache = {
      get: vi.fn(async (key: string) => store.get(key)),
      put: vi.fn(async (key: string, value: unknown) => {
        store.set(key, value)
      })
    }
    const snapshotReads = vi.fn(async (code: string) => snapshot(code))
    const setupAt = (version: string) =>
      setup({
        loadAsset: vi.fn(async (path: string) =>
          path === "/data-version.json" ? { version } : null
        ),
        getLatestModuleSnapshot: snapshotReads,
        cache
      }).handlers

    await setupAt("v1").get_module({ code: "AB1000" })
    await setupAt("v1").get_module({ code: "AB1000" })
    expect(snapshotReads).toHaveBeenCalledTimes(1)

    await setupAt("v2").get_module({ code: "AB1000" })
    expect(snapshotReads).toHaveBeenCalledTimes(2)
  })

  it("caches a missing offering for an hour", async () => {
    const put = vi.fn(async () => {})
    const { handlers } = setup({
      getLatestModuleSnapshot: vi.fn(async () => null),
      cache: { get: vi.fn(async () => undefined), put }
    })
    expect(await handlers.get_module({ code: "AB1000" })).toMatchObject({
      code: "AB1000",
      found: false
    })
    expect(put).toHaveBeenCalledWith(
      "https://ntumods.com/mcp-cache/dev/module/AB1000",
      expect.objectContaining({ value: null }),
      "public, max-age=3600, s-maxage=3600"
    )
  })

  it("keeps the on-demand policy for found offerings", async () => {
    const put = vi.fn(async () => {})
    const { handlers } = setup({
      cache: { get: vi.fn(async () => undefined), put }
    })
    await handlers.get_module({ code: "AB1000" })
    expect(put).toHaveBeenCalledWith(
      "https://ntumods.com/mcp-cache/dev/module/AB1000",
      { value: expect.objectContaining({ code: "AB1000" }) }
    )
  })

  it("serves repeated reads from the L1 cache without touching the shared cache or D1", async () => {
    const snapshotReads = vi.fn(async (code: string) => snapshot(code))
    const { deps, handlers } = setup({
      getLatestModuleSnapshot: snapshotReads
    })
    await handlers.get_module({ code: "AB1000" })
    const second = await handlers.get_module({ code: "AB1000" })
    expect(second).toMatchObject({ code: "AB1000" })
    expect(snapshotReads).toHaveBeenCalledTimes(1)
    expect(deps.cache.get).toHaveBeenCalledTimes(1)
  })

  it("ignores shared cache read failures", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const get = vi.fn(async () => {
      throw new Error("cache down")
    })
    const { handlers } = setup({
      cache: { get, put: vi.fn(async () => {}) }
    })
    const result = await handlers.get_module({ code: "AB1000" })
    expect(result).toMatchObject({ code: "AB1000" })
    expect(spy).toHaveBeenCalledWith(
      "[mcp] cache read failed",
      expect.any(Error)
    )
  })

  it("ignores shared cache write failures", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const put = vi.fn(async () => {
      throw new Error("cache down")
    })
    const { handlers } = setup({
      cache: { get: vi.fn(async () => undefined), put }
    })
    const result = await handlers.get_module({ code: "AB1000" })
    expect(result).toMatchObject({ code: "AB1000" })
    expect(spy).toHaveBeenCalledWith(
      "[mcp] cache write failed",
      expect.any(Error)
    )
  })
})

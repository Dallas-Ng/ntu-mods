import { describe, expect, it } from "vitest"

import type { AllModule } from "@/types/mods"
import { SYNONYMS, searchModules } from "@/lib/module-search"

type Module = Pick<AllModule, "code" | "title" | "categories">

const mod = (
  code: string,
  title: string,
  categories: Module["categories"] = ["CORE"]
): Module => ({ code, title, categories })

const codes = (modules: Module[]) => modules.map((module) => module.code)

describe("searchModules", () => {
  it("returns nothing for an empty query", () => {
    expect(searchModules([mod("CZ2001", "Algorithms")], "  ")).toEqual({
      results: [],
      matchedBy: {}
    })
  })

  it("matches short queries on word starts, not substrings", () => {
    const modules = [
      mod("DP2001", "Painting with Oil & Acrylic"),
      mod("ES5006", "Sustainability"),
      mod("SC1315", "Artificial Intelligence"),
      mod("BC3409", "AI in Accounting & Finance")
    ]

    const { results, matchedBy } = searchModules(modules, "ai")

    expect(codes(results)).toEqual(["SC1315", "BC3409"])
    expect(matchedBy.SC1315).toBe("title")
    expect(matchedBy.BC3409).toBe("title")
    expect(matchedBy.DP2001).toBeUndefined()
  })

  it("matches an abbreviation as a whole word", () => {
    const modules = [
      mod("DR3002", "Computer Aided Design II"),
      mod("MA4872", "Aircraft Reliability & Maintainability"),
      mod("MA4891", "AI/ML to Engineering Applications")
    ]

    expect(codes(searchModules(modules, "ai").results)).toEqual(["MA4891"])
    expect(codes(searchModules(modules, "ml").results)).toEqual(["MA4891"])
  })

  it("does not search descriptions for short queries", () => {
    const modules = [mod("CZ1011", "Programming Fundamentals")]
    const descriptions: Record<string, [string, string]> = {
      CZ1011: ["Programming Fundamentals", "Uses AI tools for data analysis"]
    }

    expect(searchModules(modules, "ai", descriptions).results).toEqual([])
  })

  it("finds a module by description only when the search file is loaded", () => {
    const modules = [
      mod("CZ1011", "Programming Fundamentals"),
      mod("CZ2001", "Algorithms")
    ]
    const descriptions: Record<string, [string, string]> = {
      CZ1011: ["Programming Fundamentals", "Uses Python for data analysis"]
    }

    expect(searchModules(modules, "python").results).toEqual([])

    const { results, matchedBy } = searchModules(
      modules,
      "python",
      descriptions
    )
    expect(codes(results)).toEqual(["CZ1011"])
    expect(matchedBy.CZ1011).toBe("description")
  })

  it("keeps code-then-title ranking for code-shaped queries", () => {
    const modules = [
      mod("CZ2001", "Algorithms"),
      mod("CZ2001A", "Algorithms Project"),
      mod("XCZ2001", "Special Topics"),
      mod("AB1234", "CZ2001 in the title"),
      mod("ZZ9999", "Unrelated")
    ]

    expect(codes(searchModules(modules, "cz2001").results)).toEqual([
      "CZ2001",
      "CZ2001A",
      "XCZ2001",
      "AB1234"
    ])
  })

  it("requires every term of a longer query to match, in title or description", () => {
    const modules = [
      mod("CT3202", "Machine Learning Fundamentals"),
      mod("SC4000", "Deep Learning"),
      mod("AB1000", "Marketing")
    ]
    const descriptions: Record<string, [string, string]> = {
      CT3202: ["Machine Learning Fundamentals", "Uses Python and statistics"],
      SC4000: ["Deep Learning", "Covers machine learning methods"]
    }

    const { results, matchedBy } = searchModules(
      modules,
      "machine learning python",
      descriptions
    )

    expect(codes(results)).toEqual(["CT3202"])
    expect(matchedBy.CT3202).toBe("description")
    expect(matchedBy.SC4000).toBeUndefined()
    expect(matchedBy.AB1000).toBeUndefined()
  })

  it("ranks title matches before description matches", () => {
    const modules = [
      mod("CT3202", "Machine Learning Fundamentals"),
      mod("SC4000", "Deep Learning")
    ]
    const descriptions: Record<string, [string, string]> = {
      CT3202: ["Machine Learning Fundamentals", "Covers deep learning"],
      SC4000: ["Deep Learning", "Covers deep learning"]
    }

    const { results, matchedBy } = searchModules(
      modules,
      "deep learning",
      descriptions
    )

    expect(codes(results)).toEqual(["SC4000", "CT3202"])
    expect(matchedBy.SC4000).toBe("title")
    expect(matchedBy.CT3202).toBe("description")
  })

  it("expands synonyms for short and long queries", () => {
    const modules = [
      mod("CT3202", "Machine Learning Fundamentals"),
      mod("CS2060", "Communication in the Age of AI")
    ]

    expect(codes(searchModules(modules, "ml").results)).toEqual(["CT3202"])
    expect(codes(searchModules(modules, "comms").results)).toEqual(["CS2060"])
    expect(SYNONYMS.ml).toContain("machine learning")
  })
})

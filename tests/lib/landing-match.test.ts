import { describe, expect, it } from "vitest"

import { getLandingPage } from "@/config/landing-pages"
import {
  LANDING_MATCH_PATHS,
  matchLandingPage,
  topicPagesForModule
} from "@/lib/landing-match"

describe("topicPagesForModule", () => {
  it("links a module to its /topics pages and leaves BDE pages out", () => {
    expect(
      topicPagesForModule("SC3000", "Artificial Intelligence", "").map(
        (page) => page.path
      )
    ).toEqual(["/topics/ai"])
    expect(
      topicPagesForModule("LK5001", "Korean Language Level 1", "")
    ).toEqual([])
  })
})

describe("matchLandingPage", () => {
  it("only links to pages that exist", () => {
    for (const path of LANDING_MATCH_PATHS) {
      expect(getLandingPage(path), path).toBeDefined()
    }
  })

  it("matches the BDE type alone to /bde", () => {
    expect(matchLandingPage({ moduleTypes: ["GLOAD"], labels: [] })?.path).toBe(
      "/bde"
    )
  })

  it("prefers no-exam BDEs when the label is set", () => {
    expect(
      matchLandingPage({ moduleTypes: ["GLOAD"], labels: ["noExam"] })?.path
    ).toBe("/bde/no-exam")
  })

  it("prefers a topic page over the BDE pages", () => {
    expect(
      matchLandingPage({
        moduleTypes: ["GLOAD"],
        labels: ["noExam"],
        topic: "languages"
      })?.path
    ).toBe("/bde/languages")
    expect(
      matchLandingPage({ moduleTypes: [], labels: [], topic: "ai" })?.path
    ).toBe("/topics/ai")
  })

  it("does not match a wider type filter or no filter", () => {
    expect(
      matchLandingPage({ moduleTypes: ["GLOAD", "CORE"], labels: [] })
    ).toBeUndefined()
    expect(
      matchLandingPage({ moduleTypes: [], labels: ["noExam"] })
    ).toBeUndefined()
  })

  describe("typed words", () => {
    function pathFor(text: string) {
      return matchLandingPage({ moduleTypes: [], labels: [], searchText: text })
        ?.path
    }

    it("matches a topic alias to its page", () => {
      const cases: Record<string, string> = {
        ai: "/topics/ai",
        " AI ": "/topics/ai",
        "machine learning": "/topics/ai",
        finance: "/topics/finance",
        startup: "/topics/entrepreneurship"
      }
      for (const [text, path] of Object.entries(cases)) {
        expect(pathFor(text), text).toBe(path)
      }
      // A typed topic wins over the BDE pages it could also belong to.
      expect(
        matchLandingPage({
          moduleTypes: ["GLOAD"],
          labels: [],
          searchText: "ai"
        })?.path
      ).toBe("/topics/ai")
    })

    it("matches a language with a suffix to /bde/languages", () => {
      for (const text of [
        "chinese",
        "korea",
        "japanese level 2",
        "korean language"
      ]) {
        expect(pathFor(text), text).toBe("/bde/languages")
      }
    })

    it("matches a sport to /bde/sports", () => {
      for (const text of ["basketball", "table tennis"]) {
        expect(pathFor(text), text).toBe("/bde/sports")
      }
    })

    it("only matches the whole query", () => {
      for (const text of [
        "ai finance",
        "chinese history",
        "basketball analytics",
        "english",
        "aided",
        ""
      ]) {
        expect(pathFor(text), text).toBeUndefined()
      }
    })
  })
})

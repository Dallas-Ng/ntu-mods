import { describe, expect, it } from "vitest"

import { getLandingPage } from "@/config/landing-pages"
import { LANDING_MATCH_PATHS, matchLandingPage } from "@/lib/landing-match"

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

  describe("typed topic words", () => {
    it("matches a whole query that names a topic", () => {
      for (const text of [
        "ai",
        " AI ",
        "machine learning",
        "film",
        "climate"
      ]) {
        expect(
          matchLandingPage({ moduleTypes: [], labels: [], searchText: text })
            ?.path,
          text
        ).toBeDefined()
      }
      expect(
        matchLandingPage({ moduleTypes: [], labels: [], searchText: "ai" })
          ?.path
      ).toBe("/topics/ai")
    })

    it("only matches the whole query", () => {
      for (const text of ["ai finance", "aided", ""]) {
        expect(
          matchLandingPage({ moduleTypes: [], labels: [], searchText: text })
        ).toBeUndefined()
      }
    })

    it("prefers the topic page over the BDE pages", () => {
      expect(
        matchLandingPage({
          moduleTypes: ["GLOAD"],
          labels: [],
          searchText: "ai"
        })?.path
      ).toBe("/topics/ai")
    })
  })

  describe("typed language and sport words", () => {
    function pathFor(text: string) {
      return matchLandingPage({ moduleTypes: [], labels: [], searchText: text })
        ?.path
    }

    it("matches a named language to /bde/languages", () => {
      for (const text of [
        "chinese",
        "Korea",
        "mandarin",
        "korean language",
        "japanese level 2"
      ]) {
        expect(pathFor(text), text).toBe("/bde/languages")
      }
    })

    it("matches a named sport to /bde/sports", () => {
      for (const text of ["basketball", "hockey", "table tennis", "yoga"]) {
        expect(pathFor(text), text).toBe("/bde/sports")
      }
    })

    it("still only matches the whole query", () => {
      for (const text of [
        "english",
        "chinese history",
        "basketball analytics"
      ]) {
        expect(pathFor(text), text).toBeUndefined()
      }
    })
  })

  describe("typed words for every topic", () => {
    function pathFor(text: string) {
      return matchLandingPage({ moduleTypes: [], labels: [], searchText: text })
        ?.path
    }

    it("matches a new topic alias to its page", () => {
      const cases: Record<string, string> = {
        finance: "/topics/finance",
        investment: "/topics/finance",
        psychology: "/topics/psychology",
        photography: "/topics/photography",
        cyber: "/topics/cybersecurity",
        startup: "/topics/entrepreneurship"
      }
      for (const [text, path] of Object.entries(cases)) {
        expect(pathFor(text), text).toBe(path)
      }
    })

    it("still only matches the whole query", () => {
      expect(pathFor("finance history")).toBeUndefined()
    })
  })
})

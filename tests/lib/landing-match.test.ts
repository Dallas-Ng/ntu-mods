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
})

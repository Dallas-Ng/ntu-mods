import { describe, expect, it } from "vitest"

import {
  countByMonth,
  parseAnnounced,
  parseSiteChange
} from "@/lib/site-changes"

const parse = (subject: string, date = "2026-12-23") =>
  parseSiteChange(subject, date)

describe("parseSiteChange", () => {
  it("drops the prefix and takes the last number as the pull request", () => {
    expect(parse("fix(transcript): explain uploads (#489) (#491)")).toEqual({
      pr: 491,
      date: "2026-12-23",
      kind: "Bug Fix",
      title: "Explain uploads"
    })
  })

  it("leaves out a hidden pull request", () => {
    expect(parse("chore: anything (#470)")).toBeUndefined()
  })

  it("leaves a name with its own capitals alone", () => {
    expect(parse("fix: iOS zoom (#1)")?.title).toBe("iOS zoom")
    expect(parse("fix: zoom on iOS (#2)")?.title).toBe("Zoom on iOS")
  })

  it("skips commits without a pull request", () => {
    expect(parse("fix: online courses")).toBeUndefined()
  })

  it("keeps a title whose colon is not a commit type", () => {
    expect(parse("Map: fullscreen mode (#1)")).toMatchObject({
      kind: "Improvement",
      title: "Map: fullscreen mode"
    })
  })

  it.each([
    ["feat(calendar): a (#1)", "New Feature"],
    ["feat(analytics): a (#1)", "Technical"],
    ["perf(e2e,ci): a (#1)", "Technical"],
    ["fix(api,mcp): a (#1)", "Bug Fix"],
    ["docs(articles): a (#1)", "Content"],
    ["docs: a (#1)", "Technical"],
    ["chore(data): a (#1)", "Data"],
    ["feat!: a (#1)", "New Feature"],
    ["Add CGPA Planner tool (#1)", "New Feature"],
    ["Fix double-counted weekly hours (#1)", "Bug Fix"],
    ["Add Playwright SEO browser tests (#1)", "Technical"],
    ["feat(feedback): attach PostHog distinct_id (#1)", "Technical"],
    ["chore(data): fix Cloudflare data (#1)", "Data"]
  ])("files %s under %s", (subject, kind) => {
    expect(parse(subject)?.kind).toBe(kind)
  })

  it("does not publish the operations dashboard's path", () => {
    expect(
      parse("feat(admin): add password-protected /cmd dashboard (#459)")?.title
    ).not.toContain("/cmd")
  })
})

describe("countByMonth", () => {
  it("counts every change, newest month first", () => {
    const months = countByMonth(
      [
        parse("fix: old (#1)", "2026-11-30"),
        parse(
          "chore(data): refresh course data (automated) (#2)",
          "2026-12-01"
        ),
        parse("chore: tidy (#3)", "2026-12-02")
      ].flatMap((change) => change ?? [])
    )
    expect(months).toEqual([
      { id: "2026-12", label: "December 2026", total: 2 },
      { id: "2026-11", label: "November 2026", total: 1 }
    ])
  })
})

describe("parseAnnounced", () => {
  const commit = (subject: string, ...added: string[]) =>
    [
      `@2027-01-20T10:00:00+08:00\t${subject}`,
      "",
      "@@ -90,0 +91,9 @@",
      ...added.map((line) => `+    ${line}`),
      ""
    ].join("\n")
  const entry = 'category: "New Feature",'

  it("finds commits that wrote their own entry", () => {
    const log =
      commit("feat: a (#1)", 'date: "19 Jan 2027",', entry) +
      commit("feat: adds to a release (#2)", entry) +
      commit("feat: only rewords (#3)", 'title: "Words",')
    expect([...parseAnnounced(log)]).toEqual([
      "feat: a (#1)",
      "feat: adds to a release (#2)"
    ])
  })

  it("keeps a commit listed when the release it added is for another day", () => {
    const old = commit("feat: b (#4)", 'date: "21 Nov 2026",', entry)
    const both = commit(
      "feat: c (#5)",
      'date: "21 Nov 2026",',
      entry,
      'date: "20 Jan 2027",',
      entry
    )
    expect([...parseAnnounced(old + both)]).toEqual(["feat: c (#5)"])
  })

  it("keeps the commit that created the changelog file listed", () => {
    const created = commit("feat: d (#6)", 'date: "20 Jan 2027",', entry)
    expect([
      ...parseAnnounced(created.replace("@@ -90", "--- /dev/null\n@@ -90"))
    ]).toEqual([])
  })
})

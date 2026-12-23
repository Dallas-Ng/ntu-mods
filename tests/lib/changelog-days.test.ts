import { describe, expect, it } from "vitest"

import { CHANGELOG } from "@/config/changelog-data"
import { groupByDay, leftOut } from "@/lib/changelog-days"
import { parseDisplayDateUtc } from "@/lib/format"
import { plainText } from "@/lib/server/data-updates"
import type { SiteChange } from "@/lib/site-changes"

describe("groupByDay", () => {
  it("adds a day for changes that no card was written for", () => {
    const card = { date: "2026-12-18", title: "card" }
    const same = { date: "2026-12-18", pr: 1 }
    const later = { date: "2026-12-21", pr: 2 }
    expect(groupByDay([card], [same, later])).toEqual([
      { date: "2026-12-21", releases: [], others: [later] },
      { date: "2026-12-18", releases: [card], others: [same] }
    ])
  })
})

describe("a card added later for an earlier day", () => {
  const change = (pr: number, date: string): SiteChange => ({
    pr,
    date,
    kind: "Bug Fix",
    title: `#${pr}`
  })
  const changes = [
    change(3, "2026-11-22"),
    change(2, "2026-11-21"),
    change(1, "2026-11-21")
  ]
  const outline = (cards: { date: string; covers?: number[] }[]) =>
    groupByDay(cards, leftOut(changes, cards)).map((day) => [
      day.date,
      day.releases.length,
      day.others.map(({ pr }) => pr)
    ])

  it("takes over that day's changes, wherever it is in the list", () => {
    const newest = { date: "2026-12-23" }
    const added = { date: "2026-11-21" }
    const expected = [
      ["2026-12-23", 1, []],
      ["2026-11-22", 0, [3]],
      ["2026-11-21", 1, [2, 1]]
    ]
    expect(outline([newest, added])).toEqual(expected)
    expect(outline([added, newest])).toEqual(expected)
  })

  it("leaves out what it covers, from its own day and others", () => {
    expect(outline([{ date: "2026-11-21", covers: [2, 3] }])).toEqual([
      ["2026-11-21", 1, [1]]
    ])
  })
})

describe("the changelog's order", () => {
  it("is by date, so the bell and landing page find the newest release", () => {
    const dates = CHANGELOG.map(({ date }) => parseDisplayDateUtc(date))
    expect(dates).toEqual([...dates].sort((a, b) => b - a))
    expect(dates).not.toContain(NaN)
  })
})

describe("the pull requests a release covers", () => {
  it("are each claimed by one release", () => {
    const covered = CHANGELOG.flatMap((release) => release.covers ?? [])
    expect(new Set(covered).size).toBe(covered.length)
  })
})

describe("the wording of written releases", () => {
  it("has no em dashes or semicolons", () => {
    const texts = CHANGELOG.flatMap(({ title, note, items }) => [
      title,
      note ?? "",
      ...items.map(({ content }) => plainText(content))
    ])
    expect(texts.filter((text) => /[\u2014;]/.test(text))).toEqual([])
  })
})

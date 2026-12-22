import { describe, expect, it } from "vitest"

import { festivalOn, festiveYear } from "@/lib/festive"

const sgt = (value: string) => new Date(`${value}+08:00`)

describe("festivalOn", () => {
  it.each([
    ["2026-12-20T23:59:59", null],
    ["2026-12-21T00:00:00", "christmas"],
    ["2026-12-27T23:59:59", "christmas"],
    ["2026-12-28T00:00:00", "new-year"],
    ["2027-01-03T23:59:59", "new-year"],
    ["2027-01-04T00:00:00", null]
  ])("at %s SGT is %s", (at, expected) => {
    expect(festivalOn(sgt(at))).toBe(expected)
  })
})

describe("festiveYear", () => {
  it("changes over at midnight in Singapore", () => {
    expect(festiveYear(sgt("2026-12-31T23:59:59"))).toEqual({
      year: 2027,
      arrived: false
    })
    expect(festiveYear(sgt("2027-01-01T00:00:00"))).toEqual({
      year: 2027,
      arrived: true
    })
  })
})

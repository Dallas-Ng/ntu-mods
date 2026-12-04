import { describe, expect, it } from "vitest"

import { durationLabel, fillLabel, timeToFull } from "@/lib/vacancy/history"

const MIN = 60_000
const at = (minutes: number) => 1_700_000_000_000 + minutes * MIN

const row = (index: string, minutes: number, vacancies: number) => ({
  index,
  at: at(minutes),
  vacancies,
  waitlist: 0
})

describe("timeToFull", () => {
  it("measures from the first open reading to the first full one", () => {
    expect(
      timeToFull([row("1", 0, 22), row("1", 30, 8), row("1", 40, 0)])
    ).toEqual({ "1": 40 * MIN })
  })

  it("omits an index that never goes full", () => {
    expect(timeToFull([row("1", 0, 22), row("1", 30, 5)])).toEqual({})
  })

  it("omits an index that was already full when first seen", () => {
    expect(timeToFull([row("1", 0, 0), row("1", 30, 0)])).toEqual({})
    // It opened later, but it went full this round before our first reading,
    // so there is nothing to measure.
    expect(
      timeToFull([row("1", 0, 0), row("1", 30, 4), row("1", 40, 0)])
    ).toEqual({})
  })

  it("keeps the first fill when an index reopens and fills again", () => {
    expect(
      timeToFull([
        row("1", 0, 22),
        row("1", 20, 0),
        row("1", 50, 3),
        row("1", 70, 0)
      ])
    ).toEqual({ "1": 20 * MIN })
  })

  it("sorts unsorted readings and handles several indexes", () => {
    expect(
      timeToFull([
        row("2", 90, 0),
        row("1", 25, 0),
        row("2", 10, 9),
        row("1", 5, 9)
      ])
    ).toEqual({ "1": 20 * MIN, "2": 80 * MIN })
  })

  it("leaves the caller's array alone", () => {
    const rows = [row("1", 30, 0), row("1", 0, 9)]
    timeToFull(rows)
    expect(rows.map((r) => r.at)).toEqual([at(30), at(0)])
  })
})

describe("durationLabel", () => {
  it.each([
    [0, "under 10 min"],
    [9 * MIN + 59_000, "under 10 min"],
    [10 * MIN, "10 min"],
    [59 * MIN, "59 min"],
    [60 * MIN, "1 hr"],
    [23 * 60 * MIN, "23 hr"],
    [24 * 60 * MIN, "1 day"],
    [2 * 24 * 60 * MIN, "2 days"]
  ])("%i ms reads %s", (ms, label) => {
    expect(durationLabel(ms)).toBe(label)
  })
})

describe("fillLabel", () => {
  it("reads naturally on a tile", () => {
    expect(fillLabel(5 * MIN)).toBe("Filled in under 10 min")
    expect(fillLabel(3 * 60 * MIN)).toBe("Filled after 3 hr")
  })
})

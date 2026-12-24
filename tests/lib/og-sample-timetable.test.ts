import { describe, expect, it } from "vitest"

import { sampleTimetable } from "../../scripts/og/sample-timetable"

const slot = (day: number, time: string, venue = "LT1") =>
  ({ type: "LEC/STUDIO", day, time, venue }) as unknown as Index

describe("the /timetable card's sample week", () => {
  it("skips an index that clashes and lists online weeks once", () => {
    const week = sampleTimetable(
      ["AA1000", "AA2000"],
      {
        AA1000: {
          1: [slot(1, "0930-1120", "ONLINE"), slot(1, "0930-1120", "LT5")]
        },
        AA2000: { 1: [slot(1, "1030-1120")], 2: [slot(1, "1130-1220")] }
      },
      {},
      2
    )
    expect(week.map((b) => [b.code, b.venue, b.start, b.end])).toEqual([
      ["AA1000", "LT5", 570, 690],
      ["AA2000", "LT1", 690, 750]
    ])
  })

  it("never picks two exams on one day", () => {
    const week = sampleTimetable(
      ["AA1000", "AA2000", "AA3000"],
      {
        AA1000: { 1: [slot(1, "0930-1120")] },
        AA2000: { 1: [slot(2, "0930-1120")] },
        AA3000: { 1: [slot(3, "0930-1120")] }
      },
      { AA1000: { date: "5 May 2027" }, AA2000: { date: "5 May 2027" } },
      2
    )
    expect(week.map((b) => b.code)).toEqual(["AA1000", "AA3000"])
  })

  it("plans fewer modules, or none, when they do not all run", () => {
    const one = { AA1000: { 1: [slot(1, "0930-1120")] } }
    expect(sampleTimetable(["AA1000", "AA2000"], one, {})).toHaveLength(1)
    expect(sampleTimetable(["AA1000"], {}, {})).toEqual([])
  })

  it("gives up quickly on big modules that never make a full week", () => {
    const indexes: Record<string, Record<string, Index[]>> = {}
    for (let i = 0; i < 7; i++) {
      indexes[`AA${i}`] = Object.fromEntries(
        Array.from({ length: 40 }, (_, k) => [
          k,
          [slot(1 + (k % 2), `${10 + (k % 8)}00-${10 + (k % 8)}${20 + k}`)]
        ])
      )
    }
    for (let i = 0; i < 5; i++) {
      indexes[`BB${i}`] = {
        1: [slot(1, "0930-1750"), slot(2, "0930-1750")]
      }
    }
    const week = sampleTimetable(Object.keys(indexes), indexes, {})
    expect(week.length).toBeGreaterThan(0)
  }, 5000)
})

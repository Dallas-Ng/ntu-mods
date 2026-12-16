import { describe, expect, it } from "vitest"

import { computeModuleWorkload } from "@/lib/module-workload"

const slot = (s: Partial<Index>): Index => ({
  key: "00001",
  type: "LEC",
  group: "1",
  day: 1,
  time: "0830-1120",
  venue: "LT1",
  remarks: "",
  duration: 6,
  ...s
})

describe("computeModuleWorkload", () => {
  it("counts a class split into in-person and online weeks once (AB1201)", () => {
    const w = computeModuleWorkload([
      slot({
        type: "SEM",
        venue: "S4-SR6",
        remarks: "Teaching Wk1-9,11-13"
      }),
      slot({ type: "SEM", venue: "ONLINE", remarks: "Teaching Wk10" })
    ])
    expect(w.totalHours).toBe(3)
    expect(w.byType.sem).toBe(3)
    expect(w.minHours).toBe(w.maxHours)
  })

  it("counts a lecture broadcast to two rooms once", () => {
    const w = computeModuleWorkload([
      slot({ venue: "LT1" }),
      slot({ venue: "LT2" })
    ])
    expect(w.totalHours).toBe(3)
  })

  it("weights a class by the weeks it runs (AB1088)", () => {
    const w = computeModuleWorkload([
      slot({ day: 4, time: "1430-1720", remarks: "Teaching Wk1-9,11-13" }),
      slot({
        day: 4,
        time: "1430-1720",
        venue: "ONLINE",
        remarks: "Teaching Wk10"
      }),
      slot({
        type: "SEM",
        time: "1430-1620",
        duration: 4,
        remarks: "Teaching Wk3,4,6,7"
      })
    ])
    // 3 hrs every week, plus 2 hrs in 4 of 13 weeks = 3.6 a week
    expect(w.totalHours).toBe(3.5)
    expect(w.byType.lec).toBe(3)
    expect(w.byType.sem).toBe(0.5)
    expect(w.minHours).toBe(3)
    expect(w.maxHours).toBe(5)
  })

  it("adds a tutorial that skips week 1 as nearly a full hour", () => {
    const w = computeModuleWorkload([
      slot({ duration: 4 }),
      slot({ type: "TUT", day: 3, duration: 2, remarks: "Teaching Wk2-13" })
    ])
    expect(w.totalHours).toBe(3)
    expect(w.minHours).toBe(2)
    expect(w.maxHours).toBe(3)
  })

  it("averages a short special term over its own weeks (CC0006)", () => {
    const w = computeModuleWorkload([
      slot({
        type: "TUT",
        day: 2,
        time: "1900-2150",
        remarks: "Teaching Wk1-5"
      }),
      slot({
        type: "TUT",
        day: 4,
        time: "1900-2150",
        remarks: "Teaching Wk1-5"
      })
    ])
    expect(w.totalHours).toBe(6)
  })

  it("splits the total so the types add up to it (AB2008)", () => {
    // 4 hrs of LEC in 11 weeks and 2 hrs of SEM in one, over weeks 2 to 13:
    // 92 half hours / 12 weeks = 3.83 hrs, so 4 in all, 3.5 LEC and 0.5 SEM
    const w = computeModuleWorkload([
      slot({ time: "0830-1220", duration: 8, remarks: "Teaching Wk2-9,11-13" }),
      slot({
        type: "SEM",
        time: "1030-1220",
        duration: 4,
        remarks: "Teaching Wk4"
      })
    ])
    expect(w.totalHours).toBe(4)
    expect(w.byType.lec).toBe(3.5)
    expect(w.byType.sem).toBe(0.5)
  })

  it("flags modules whose classes all run outside teaching weeks", () => {
    const w = computeModuleWorkload([
      slot({ type: "PRJ", remarks: "Not conducted during Teaching Weeks" })
    ])
    expect(w.totalHours).toBe(0)
    expect(w.outsideTeachingWeeks).toBe(true)
  })

  it("returns zero for a module with no slots", () => {
    const w = computeModuleWorkload([])
    expect(w.totalHours).toBe(0)
    expect(w.outsideTeachingWeeks).toBe(false)
  })
})

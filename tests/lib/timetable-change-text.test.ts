import {
  describeChange,
  describeIndex,
  groupIntoSteps
} from "@/lib/timetable-change-text"
import type { AcceptedSlot, TimetableChange } from "@/lib/timetable-changes"
import { describe, expect, it } from "vitest"

const tut = (over: Partial<Record<number, string | number>> = {}) =>
  Object.assign(
    ["TUT", "T1", 1, "1330-1420", "TR1", "Teaching Wk2-13"],
    over
  ) as AcceptedSlot

const change = (over: Partial<TimetableChange> = {}): TimetableChange => ({
  moduleKey: "A",
  indexKey: "1",
  kind: "updated",
  was: [tut()],
  now: [tut()],
  ...over
})

const text = (now: AcceptedSlot[], was = [tut()]) =>
  describeChange(change({ was, now })).map((t) => [t.now, t.was])

describe("describeChange", () => {
  it("says where a class moved to", () => {
    expect(text([tut({ 2: 2, 3: "0930-1020" })])).toEqual([
      ["Your tutorial moved to Tuesday, 9.30 am", "It was Monday, 1.30 pm."]
    ])
    expect(text([tut({ 3: "1330-1520" })])).toEqual([
      ["Your Monday tutorial now ends at 3.20 pm", "It ended at 2.20 pm."]
    ])
    expect(text([tut({ 2: 0 })])).toEqual([
      ["Your tutorial is now online", "It was Monday, 1.30 pm."]
    ])
  })

  it("names the day when only the venue or weeks changed", () => {
    expect(text([tut({ 4: "ONLINE" })])).toEqual([
      ["Your Monday tutorial is now online", "It was in TR1."]
    ])
    expect(text([tut({ 5: "Teaching Wk2-5" })])).toEqual([
      ["Your Monday tutorial now runs in weeks 2-5", "It ran in weeks 2-13."]
    ])
  })

  it("says when only some weeks go online", () => {
    expect(
      text([
        tut({ 5: "Teaching Wk2-9,11-13" }),
        tut({ 4: "ONLINE", 5: "Teaching Wk10" })
      ])
    ).toEqual([
      [
        "Your Monday tutorial is now online in week 10",
        "Other weeks stay in TR1."
      ]
    ])
  })

  it("covers added and removed classes and exams", () => {
    expect(text([tut()], [])).toEqual([
      ["You have a new tutorial on Monday, 1.30 pm", undefined]
    ])
    expect(text([])).toEqual([
      ["Your tutorial on Monday, 1.30 pm was removed", undefined]
    ])
    const exam = (was: string | null, now: string | null) =>
      describeChange(change({ was: [], now: [], exam: { was, now } }))[0].now
    const on = (day: number) => `${day} April 2027, 9.00 am - 11.00 am`
    expect(exam(on(27), on(28))).toBe("Your exam is now 28 April")
    expect(exam(on(27), null)).toBe("Your exam was removed")
    expect(exam(null, on(28))).toBe(
      "You have an exam on 28 April, 9.00 am - 11.00 am"
    )
  })

  it("puts a move before a venue", () => {
    expect(
      describeChange(change({ now: [tut({ 2: 2, 4: "TR9" })] })).map(
        ({ about }) => about
      )
    ).toEqual(["time", "venue"])
  })
})

describe("groupIntoSteps", () => {
  const venue = (moduleKey: string) =>
    change({ moduleKey, now: [tut({ 4: "TR9" })] })
  const keys = (changes: TimetableChange[]) =>
    groupIntoSteps(changes).map((step) => step.map((c) => c.moduleKey))

  it("asks first, and puts venue-only courses on one screen", () => {
    expect(
      keys([
        venue("V1"),
        change({ moduleKey: "M", now: [tut({ 2: 2 })] }),
        venue("V2"),
        change({ moduleKey: "C", kind: "course-gone" }),
        change({ moduleKey: "I", kind: "index-gone" })
      ])
    ).toEqual([["I"], ["C"], ["M"], ["V1", "V2"]])
    expect(keys([venue("V1")])).toEqual([["V1"]])
  })
})

describe("describeIndex", () => {
  it("lists what differs between indexes", () => {
    expect(
      describeIndex([
        { type: "LEC", day: 1, time: "0830-1020" },
        { type: "LAB", day: 5, time: "1630-1820" },
        { type: "TUT", day: 2, time: "1230-1320" }
      ])
    ).toBe("Tue 12.30 pm, Fri 4.30 pm")
  })
})

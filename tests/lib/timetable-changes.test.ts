import { describe, expect, it } from "vitest"

import {
  acceptClass,
  applyChoices,
  findClashes,
  findTimetableChanges,
  recordOwnEdits,
  type TimetableData
} from "@/lib/timetable-changes"

const slot = (over: Partial<Index> = {}): Index => ({
  key: "10001",
  type: "TUT",
  group: "T1",
  day: 1,
  time: "0930-1020",
  venue: "TR1",
  remarks: "",
  duration: 2,
  ...over
})

const exam = (date: string): Exam => ({
  date,
  day: 1,
  start_time: "9.00 am",
  end_time: "11.00 am",
  key: "SC1000",
  name: "TEST"
})

const data = (over: Partial<TimetableData> = {}): TimetableData => ({
  semester: "2026;2",
  indexes: { SC1000: { "10001": [slot()], "10002": [slot({ day: 2 })] } },
  exams: { SC1000: exam("1 May 2027") },
  ...over
})

const plan = { SC1000: "10001" }
const accepted = { SC1000: acceptClass(data(), "SC1000", "10001") }

describe("findTimetableChanges", () => {
  it("finds nothing when the data is the same, in any order", () => {
    const two = [slot(), slot({ day: 3 })]
    const before = data({ indexes: { SC1000: { "10001": two } } })
    const after = data({
      indexes: { SC1000: { "10001": [...two].reverse() } }
    })
    expect(
      findTimetableChanges(
        plan,
        { SC1000: acceptClass(before, "SC1000", "10001") },
        after
      )
    ).toEqual([])
  })

  it("lists only the classes that differ", () => {
    const [change] = findTimetableChanges(
      plan,
      accepted,
      data({ indexes: { SC1000: { "10001": [slot({ venue: "TR9" })] } } })
    )
    expect(change.kind).toBe("updated")
    expect(change.was[0][4]).toBe("TR1")
    expect(change.now[0][4]).toBe("TR9")
    expect(change.exam).toBeUndefined()
  })

  it("reports a moved exam on its own", () => {
    const [change] = findTimetableChanges(
      plan,
      accepted,
      data({ exams: { SC1000: exam("5 May 2027") } })
    )
    expect(change).toMatchObject({ kind: "updated", was: [], now: [] })
    expect(change.exam?.now).toContain("5 May 2027")
  })

  it("tells a dropped index from a dropped course, even with no record", () => {
    const indexGone = data({ indexes: { SC1000: { "10002": [slot()] } } })
    const courseGone = data({ indexes: { SC2000: { "1": [slot()] } } })
    expect(findTimetableChanges(plan, {}, indexGone)[0].kind).toBe("index-gone")
    expect(findTimetableChanges(plan, undefined, courseGone)[0].kind).toBe(
      "course-gone"
    )
  })

  it("concludes nothing from files that did not load", () => {
    expect(
      findTimetableChanges(plan, accepted, data({ indexes: {}, exams: {} }))
    ).toEqual([])
    expect(findTimetableChanges(plan, accepted, data({ exams: {} }))).toEqual(
      []
    )
  })

  it("asks once about a missing index that is kept, and again if it returns", () => {
    const gone = data({ indexes: { SC1000: { "10002": [slot()] } } })
    const kept = { SC1000: acceptClass(gone, "SC1000", "10001") }
    expect(findTimetableChanges(plan, kept, gone)).toEqual([])
    expect(findTimetableChanges(plan, kept, data())[0]).toMatchObject({
      kind: "updated",
      was: []
    })
  })
})

describe("recordOwnEdits", () => {
  it("records new and switched classes, and drops removed ones", () => {
    const first = recordOwnEdits(plan, undefined, data())
    expect(first).toEqual(accepted)
    const switched = recordOwnEdits({ SC1000: "10002" }, first, data())
    expect(switched?.SC1000.index).toBe("10002")
    expect(recordOwnEdits({}, first, data())).toEqual({})
  })

  it("keeps an entry that differs, so the change is not accepted unseen", () => {
    const moved = data({
      indexes: { SC1000: { "10001": [slot({ day: 5 })] } }
    })
    expect(recordOwnEdits(plan, accepted, moved)).toBe(accepted)
  })

  it("records again when the entry is from another semester", () => {
    const old = { SC1000: { ...accepted.SC1000, semester: "2026;1" } }
    expect(recordOwnEdits(plan, old, data())).toEqual(accepted)
  })
})

describe("applyChoices", () => {
  it("keeps, switches and removes", () => {
    expect(
      applyChoices(
        { A: "1", B: "1", C: "1", D: "1" },
        {
          A: { action: "keep" },
          B: { action: "switch", index: "2" },
          C: { action: "remove" }
        }
      )
    ).toEqual({ A: "1", B: "2", D: "1" })
  })
})

describe("findClashes", () => {
  it("needs the same time and a shared teaching week", () => {
    const mine = [slot({ remarks: "Teaching Wk1-6" })]
    expect(
      findClashes(mine, {
        SAME: [slot({ remarks: "Teaching Wk6" })],
        OTHER_WEEKS: [slot({ remarks: "Teaching Wk7-13" })],
        OTHER_DAY: [slot({ day: 4 })]
      })
    ).toEqual(["SAME"])
  })
})

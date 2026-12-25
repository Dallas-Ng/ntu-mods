import { describe, expect, it } from "vitest"

import {
  acceptClass,
  type AcceptedSlot,
  type TimetableData
} from "@/lib/accepted-classes"
import {
  applyChoices,
  compareClasses,
  compareExams,
  findClashes,
  findTimetableChanges,
  recordOwnEdits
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

  it("ignores remarks that are written differently but mean the same", () => {
    const written = (remarks: string) =>
      data({ indexes: { SC1000: { "10001": [slot({ remarks })] } } })
    const before = acceptClass(written("Teaching Wk2-4"), "SC1000", "10001")
    expect(
      findTimetableChanges(
        plan,
        { SC1000: before },
        written("Teaching Wk2,3,4")
      )
    ).toEqual([])
  })

  it("ignores a room that is only punctuated differently", () => {
    const at = (venue: string) =>
      data({ indexes: { SC1000: { "10001": [slot({ venue })] } } })
    const entry = acceptClass(at("RPR SR1"), "SC1000", "10001")
    expect(
      findTimetableChanges(plan, { SC1000: entry }, at("RPR-SR1"))
    ).toEqual([])
    expect(
      findTimetableChanges(plan, { SC1000: entry }, at("RPR-SR2"))
    ).toHaveLength(1)
  })

  it("does not call a class removed when only its online week went", () => {
    const room = slot({ remarks: "Teaching Wk2-9" })
    const online = slot({ venue: "ONLINE", remarks: "Teaching Wk10" })
    const both = data({ indexes: { SC1000: { "10001": [room, online] } } })
    const one = data({ indexes: { SC1000: { "10001": [room] } } })
    const review = (from: TimetableData, to: TimetableData) => {
      const [change] = findTimetableChanges(
        plan,
        { SC1000: acceptClass(from, "SC1000", "10001") },
        to
      )
      return compareClasses(change.was, change.now)
    }
    expect(review(both, one)).toMatchObject([
      { status: "changed", fields: [{ label: "Venue" }, { label: "Weeks" }] }
    ])
    expect(review(one, both)).toMatchObject([{ status: "changed" }])
  })

  it("compares a later exam with the last one seen when exams fail", () => {
    const failed = data({ exams: {} })
    const entry = acceptClass(failed, "SC1000", "10001", accepted.SC1000)
    expect(entry.exam).toContain("1 May 2027")
    const none = data({ exams: { SC2000: exam("1 May 2027") } })
    expect(
      acceptClass(none, "SC1000", "10001", accepted.SC1000).exam
    ).toBeNull()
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
    expect(change).toMatchObject({ kind: "updated" })
    expect(compareClasses(change.was, change.now)).toEqual([])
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
      kind: "index-back"
    })
    // Its exam going later is no reason to ask about it again.
    expect(
      findTimetableChanges(plan, kept, {
        ...gone,
        exams: { SC2000: exam("1 May 2027") }
      })
    ).toEqual([])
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
          C: { action: "remove" },
          D: { action: "switch" }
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

describe("what must not be missed", () => {
  const at = (indexes: Record<string, unknown[]>, exam?: string) => {
    const base = data({ indexes: { SC1000: indexes } as never })
    if (!exam) return { ...base, exams: {} }
    const row = {
      date: exam,
      day: 1,
      start_time: "9.00 am",
      end_time: "11.00 am",
      key: "SC1000",
      name: "X"
    }
    return { ...base, exams: { SC1000: row } as never }
  }
  const one = [slot()]

  it("keeps the exam of a course through a change of index", () => {
    const before = acceptClass(
      at({ "10001": one }, "27 April 2027"),
      "SC1000",
      "10001"
    )
    const both = { "10001": one, "10002": one }
    const next = recordOwnEdits(
      { SC1000: "10002" },
      { SC1000: before },
      at(both)
    )
    const [change] = findTimetableChanges(
      { SC1000: "10002" },
      next,
      at(both, "28 April 2027")
    )
    expect(change.exam?.was).toContain("27 April")
  })

  it("remembers a kept index and compares it when it returns", () => {
    const before = acceptClass(at({ "10001": one }), "SC1000", "10001")
    const gone = at({ "10002": one })
    const kept = acceptClass(gone, "SC1000", "10001", before)
    expect(findTimetableChanges(plan, { SC1000: kept }, gone)).toEqual([])
    const [back] = findTimetableChanges(
      plan,
      { SC1000: kept },
      at({ "10001": [slot({ day: 4 })] })
    )
    expect(back.kind).toBe("index-back")
    expect(compareClasses(back.was, back.now)).toHaveLength(1)
  })

  it("asks again when a kept course returns under other indexes", () => {
    const none = data({ indexes: { SC2000: { "1": one } } as never })
    const kept = acceptClass(none, "SC1000", "10001")
    expect(findTimetableChanges(plan, { SC1000: kept }, none)).toEqual([])
    expect(
      findTimetableChanges(plan, { SC1000: kept }, at({ "10005": one }))[0].kind
    ).toBe("index-gone")
  })

  it("does not quiz about a leftover plan, but follows an updated one", () => {
    const now = at({ "10001": one })
    const old = { AA1: "1", AA2: "2", AA3: "3", SC1000: "10001" }
    const adopted = recordOwnEdits(old, undefined, now)
    expect(findTimetableChanges(old, undefined, now)).toEqual([])
    expect(findTimetableChanges(old, adopted, now)).toEqual([])

    const accepted = recordOwnEdits(plan, undefined, now, true)
    const moved = at({ "10001": [slot({ day: 4 })] })
    expect(findTimetableChanges(plan, accepted, moved, true)).toHaveLength(1)
    expect(findTimetableChanges({ AA1: "1" }, undefined, now, true)).toEqual([])
  })
})

describe("compareClasses", () => {
  const tut = (over: Partial<Record<number, string | number>> = {}) =>
    Object.assign(
      ["TUT", "T1", 1, "0930-1020", "TR1", "Teaching Wk2-13"],
      over
    ) as AcceptedSlot

  it("says when online and in-person weeks swap", () => {
    const at = (venue: string, weeks: string) =>
      tut({ 4: venue, 5: `Teaching Wk${weeks}` })
    const [change] = compareClasses(
      [at("TR1", "1-7"), at("ONLINE", "8-13")],
      [at("ONLINE", "1-7"), at("TR1", "8-12")]
    )
    expect(change.fields.map(({ label }) => label)).toContain("Venue")
  })

  it("shows only the field that differs", () => {
    expect(compareClasses([tut()], [tut({ 4: "TR9" })])).toEqual([
      {
        type: "Tutorial",
        time: "Mon 0930-1020",
        status: "changed",
        weeks: "Wk2-13",
        sharesDay: false,
        fields: [{ label: "Venue", was: "TR1", now: "TR9" }]
      }
    ])
  })

  it("follows a class to its new time", () => {
    const [change] = compareClasses([tut()], [tut({ 2: 3 })])
    expect(change.fields).toEqual([
      { label: "Time", was: "Mon 0930-1020", now: "Wed 0930-1020" }
    ])
  })

  it("leaves out an online week that did not change", () => {
    const online = tut({ 4: "ONLINE", 5: "Teaching Wk10" })
    const [change] = compareClasses(
      [tut({ 5: "Teaching Wk2-9" }), online],
      [tut({ 4: "TR9", 5: "Teaching Wk2-9" }), online]
    )
    expect(change.fields).toEqual([{ label: "Venue", was: "TR1", now: "TR9" }])
  })

  it("joins a class listed once per venue, and says when each applies", () => {
    const [change, ...rest] = compareClasses(
      [tut()],
      [
        tut({ 5: "Teaching Wk2-9,11-13" }),
        tut({ 4: "ONLINE", 5: "Teaching Wk10" })
      ]
    )
    expect(rest).toEqual([])
    expect(change.fields).toEqual([
      {
        label: "Venue",
        was: "TR1",
        now: "TR1 (Wk2-9, 11-13), ONLINE (Wk10)"
      }
    ])
  })

  it("lists classes with no counterpart as added or removed", () => {
    expect(
      compareClasses([tut()], [tut({ 0: "LAB" })]).map((c) => [
        c.type,
        c.status
      ])
    ).toEqual([
      ["Lab", "added"],
      ["Tutorial", "removed"]
    ])
  })
})

describe("compareExams", () => {
  const exam = (date: string, time = "9.00 am - 11.00 am") =>
    `${date} April 2027, ${time}`

  it("shows only the part that moved", () => {
    expect(compareExams(exam("27"), exam("28"))).toEqual({
      was: "27 April",
      now: "28 April"
    })
    expect(compareExams(exam("27"), exam("27", "1.00 pm - 3.00 pm"))).toEqual({
      was: "9.00 am - 11.00 am",
      now: "1.00 pm - 3.00 pm"
    })
    expect(compareExams(null, exam("27"))).toEqual({
      was: "none",
      now: "27 April, 9.00 am - 11.00 am"
    })
  })
})

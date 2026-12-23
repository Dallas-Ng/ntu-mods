import { describe, expect, it } from "vitest"

import { withTestCalendar } from "../fixtures/calendar"

const { getIcs } = await withTestCalendar(() => import("@/lib/get-ics"))

const index = (overrides: Partial<Index> = {}): Index => ({
  key: "IDX1",
  type: "LEC",
  group: "1",
  day: 1,
  time: "0830-0930",
  venue: "LT1",
  remarks: "",
  duration: 2,
  ...overrides
})

/** Class events only, not the holidays and weeks that frame the semester. */
const classEvents = (ics: string | undefined) =>
  (ics ?? "").match(/UID:[^\r]*-w\d+@ntumods\.com/g) ?? []

describe("getIcs", () => {
  it("puts the venue in the event location", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      { IDX1: [index()] },
      { CZ2001: "Algorithms" }
    )
    expect(ics).toContain("LOCATION:LT1")
  })

  it("skips slots with no fixed day (online/no timeslot)", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      { IDX1: [index({ day: 0 })] },
      { CZ2001: "Algorithms" }
    )
    expect(ics).not.toContain("BEGIN:VEVENT")
  })

  it("expands weekly remarks into one event per teaching week", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      // Thursday: the made-up semester has no Thursday holiday
      { IDX1: [index({ day: 4, remarks: "Teaching Wk1,3-13" })] },
      { CZ2001: "Algorithms" }
    )
    // weeks 1,3,4,5,6,7,8,9,10,11,12,13 => 12 events
    expect(classEvents(ics)).toHaveLength(12)
  })

  it("drops a class on a public holiday and exports the holiday instead", () => {
    // Week 5 Monday is a replacement holiday.
    const ics = getIcs(
      { CZ2001: "IDX1" },
      { IDX1: [index({ remarks: "Teaching Wk4-6" })] },
      { CZ2001: "Algorithms" }
    )
    expect(classEvents(ics)).toHaveLength(2)
    expect(ics).not.toContain("DTSTART:20310210T083000")
    expect(ics).toContain(
      "SUMMARY:Long Holiday (replacement holiday): no classes"
    )
    expect(ics).toContain("DTSTART;VALUE=DATE:20310210")
  })

  it("drops classes after an early dismissal and notes ones cut short", () => {
    // Classes end at 14:30 on Tuesday of week 9.
    const ics = getIcs(
      { LATE: "IDX1", SPAN: "IDX2" },
      {
        IDX1: [index({ key: "IDX1", day: 2, time: "1530-1630" })],
        IDX2: [index({ key: "IDX2", day: 2, time: "1330-1530" })]
      },
      { LATE: "Late class", SPAN: "Spanning class" }
    )
    expect(ics).not.toContain("DTSTART:20310318T153000")
    expect(ics).toContain("DTSTART:20310318T133000")
    expect(ics).toContain("Eve of Midweek Holiday: classes end at 14:30.")
  })

  it("drops only classes that overlap a no-class window", () => {
    // Friday of week 3 has no classes 10:30 to 14:30.
    const friday = (key: string, time: string) => [
      index({ key, time, day: 5, remarks: "Teaching Wk3" })
    ]
    const ics = getIcs(
      { MORNING: "A", MIDDAY: "B", LATE: "C" },
      {
        A: friday("A", "0830-0930"),
        B: friday("B", "1330-1530"),
        C: friday("C", "1430-1530")
      }
    )
    expect(ics).toContain("DTSTART:20310131T083000")
    expect(ics).not.toContain("DTSTART:20310131T133000")
    expect(ics).toContain("DTSTART:20310131T143000")
    expect(ics).toContain("SUMMARY:Union Day: no classes")
  })

  it("keeps a custom block on a public holiday", () => {
    const ics = getIcs(
      { gym: "IDX1" },
      {
        IDX1: [
          index({ isCustom: true, remarks: "Gym", type: "LEC" as IndexType })
        ]
      },
      { gym: "Gym Session" },
      undefined,
      { gym: "Gym" }
    )
    expect(ics).toContain("DTSTART:20310210T083000")
  })

  it("frames the semester with recess and exam weeks", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      { IDX1: [index()] },
      { CZ2001: "Algorithms" }
    )
    expect(ics).toContain("SUMMARY:Recess week")
    expect(ics).toContain("DTSTART;VALUE=DATE:20310303")
    expect(ics).toContain("SUMMARY:Revision and exam weeks")
  })

  it("produces no events for indexes not conducted during teaching weeks", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      {
        IDX1: [index({ remarks: "Not conducted during Teaching Weeks" })]
      },
      { CZ2001: "Algorithms" }
    )
    expect(ics).not.toContain("BEGIN:VEVENT")
  })

  it("places week 8 after the recess week", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      { IDX1: [index({ remarks: "Teaching Wk8" })] },
      { CZ2001: "Algorithms" }
    )
    expect(ics).toContain("DTSTART:20310310T083000")
  })

  it("labels a custom block's type from remarks, not the type field", () => {
    const ics = getIcs(
      { gym: "IDX1" },
      {
        IDX1: [
          index({ isCustom: true, remarks: "Gym", type: "LEC" as IndexType })
        ]
      },
      { gym: "Gym Session" },
      undefined,
      { gym: "Gym" }
    )
    expect(ics).toContain("SUMMARY:[Gym] Gym")
    expect(ics).not.toContain("(1)")
  })

  it("includes module and index-level remarks with index override taking priority", () => {
    const ics = getIcs(
      { CZ2001: "IDX1" },
      { IDX1: [index()] },
      { CZ2001: "Algorithms" },
      undefined,
      undefined,
      { CZ2001: "module note" },
      { "CZ2001:IDX1": "index note" }
    )
    expect(ics).toContain("Note: index note")
    expect(ics).not.toContain("Note: module note")
  })
})

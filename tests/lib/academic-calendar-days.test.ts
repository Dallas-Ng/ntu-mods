import { describe, expect, it } from "vitest"

import {
  dayNotes,
  keyDates,
  monthGrid,
  mondayOf,
  semesterMonths,
  semesterWeeks,
  weekLabel
} from "@/lib/academic-calendar-days"

import { calendar, s1, s2 } from "../fixtures/calendar"

describe("semesterWeeks", () => {
  it("runs weeks 1-7, recess, 8-13, then three exam weeks", () => {
    expect(
      semesterWeeks(s1)
        .map((w) => w.short)
        .join(" ")
    ).toBe("1 2 3 4 5 6 7 R 8 9 10 11 12 13 E E E")
  })
})

describe("weekLabel", () => {
  it("labels teaching, recess, exam and outside weeks", () => {
    expect(weekLabel(s1, "2030-08-12")?.long).toBe("Teaching Week 1")
    expect(weekLabel(s1, "2030-09-30")?.kind).toBe("recess")
    expect(weekLabel(s1, "2030-12-02")?.kind).toBe("exams")
    expect(weekLabel(s1, "2030-08-05")).toBeUndefined()
  })
})

describe("monthGrid", () => {
  it("starts rows on Monday and blanks days from other months", () => {
    const august = monthGrid(2026, 8)
    // 1 Aug 2026 is a Saturday
    expect(august.rows[0].monday).toBe("2026-07-27")
    expect(august.rows[0].days).toEqual([
      null,
      null,
      null,
      null,
      null,
      "2026-08-01",
      "2026-08-02"
    ])
    expect(august.rows.at(-1)?.days[0]).toBe("2026-08-31")
    expect(august.rows).toHaveLength(6)
  })

  it("ends December without spilling into January", () => {
    const december = monthGrid(2026, 12)
    expect(december.rows.at(-1)?.days.filter(Boolean).at(-1)).toBe("2026-12-31")
  })
})

describe("semesterMonths", () => {
  it("runs from the month of week 1 to the month exams end", () => {
    expect(semesterMonths(s1).map((m) => m.month)).toEqual([8, 9, 10, 11, 12])
  })
})

describe("dayNotes", () => {
  it.each([
    ["2031-02-08", "holiday", "Long Holiday: no classes"],
    ["2031-02-10", "holiday", "Long Holiday (replacement holiday): no classes"],
    ["2031-03-18", "early", "Eve of Midweek Holiday: classes end at 14:30"],
    ["2031-01-31", "noClasses", "Union Day: no classes 10:30 to 14:30"],
    ["2031-01-06", "event", "Orientation (For PG Only)"]
  ])("%s", (date, type, text) => {
    expect(dayNotes(calendar, date)).toEqual([{ type, text }])
  })

  it("says nothing about an ordinary day", () => {
    expect(dayNotes(calendar, "2031-01-14")).toEqual([])
  })
})

describe("mondayOf", () => {
  it("maps Sunday back to its Monday", () => {
    expect(mondayOf("2026-08-16")).toBe("2026-08-10")
    expect(mondayOf("2026-08-10")).toBe("2026-08-10")
  })
})

describe("keyDates", () => {
  const list = (sem: typeof s1) =>
    keyDates(calendar, sem).map((d) =>
      [d.start, d.name, d.detail].filter(Boolean).join(", ")
    )

  it("lists a semester in date order, with what each date means", () => {
    expect(list(s2)).toEqual([
      "2031-01-01, Holiday Before Term, Public holiday",
      "2031-01-06, Orientation, For PG Only",
      "2031-01-31, Union Day, No classes 10:30 to 14:30",
      // The weekend it replaces is left out
      "2031-02-10, Long Holiday (in lieu), No classes",
      "2031-03-03, Recess week",
      "2031-03-18, Eve of Midweek Holiday, Classes end at 14:30",
      "2031-03-19, Midweek Holiday, No classes",
      "2031-04-21, Revision and exams",
      "2031-05-03, Saturday Holiday, Public holiday"
    ])
  })

  it("includes events that began before the first month shown", () => {
    expect(list(s1)[0]).toBe("2030-07-22, Orientation")
  })
})

import { describe, expect, it } from "vitest"

import { monthsView } from "@/lib/academic-calendar-days"
import { calendarStatus, semesterNow } from "@/lib/semester-now"

import { calendar } from "../fixtures/calendar"

const calendars = [calendar]

describe("calendarStatus", () => {
  it.each([
    ["first day", "2030-08-12", { kind: "teaching", week: 1 }],
    ["weekend after week 1", "2030-08-18", { kind: "teaching", week: 1 }],
    ["recess", "2030-10-02", { kind: "recess" }],
    ["weekend after recess", "2030-10-06", { kind: "recess" }],
    ["first day after recess", "2030-10-07", { kind: "teaching", week: 8 }],
    ["last teaching day", "2030-11-17", { kind: "teaching", week: 13 }],
    ["last exam day", "2030-12-06", { kind: "exams" }]
  ])("%s", (_, today, expected) => {
    expect(calendarStatus(calendars, today)).toEqual({
      semester: "2030;1",
      ...expected
    })
  })

  it("points to the next semester during a break", () => {
    expect(calendarStatus(calendars, "2030-12-07")).toEqual({
      kind: "between",
      next: { semester: "2030;2", start: "2031-01-13" }
    })
  })

  it("has no next semester after the last published one", () => {
    expect(calendarStatus(calendars, "2031-06-01")).toEqual({ kind: "between" })
  })
})

describe("semesterNow", () => {
  it.each([
    [
      "8 days before term",
      "2031-01-05",
      "results",
      "Semester 2 starts in 8 days"
    ],
    [
      "7 days before term",
      "2031-01-06",
      "prepare",
      "Semester 2 starts in 7 days"
    ],
    [
      "the day before term",
      "2031-01-12",
      "prepare",
      "Semester 2 starts tomorrow"
    ],
    ["week 1", "2031-01-13", "addDrop", "Teaching Week 1"],
    ["the end of week 2", "2031-01-26", "addDrop", "Teaching Week 2"],
    ["week 3", "2031-01-27", "teaching", "Teaching Week 3"],
    ["recess", "2031-03-05", "recess", "Recess week"],
    ["exams", "2031-04-21", "exams", "Revision and exam weeks"],
    ["35 days after exams", "2031-06-13", "results", "Semester break"],
    ["36 days after exams", "2031-06-14", "prepare", "Semester break"]
  ])("%s", (_, today, phase, headline) => {
    expect(semesterNow(calendars, today)).toMatchObject({ phase, headline })
  })

  it.each([
    [
      "before recess",
      "2031-02-28",
      "Recess week starts in 3 days, on Mon 3 Mar."
    ],
    ["in recess", "2031-03-09", "Classes resume tomorrow, on Mon 10 Mar."],
    [
      "after recess",
      "2031-03-10",
      "Revision and exams start in 42 days, on Mon 21 Apr."
    ],
    [
      "on the last exam day",
      "2031-05-09",
      "The exam period ends today, on Fri 9 May."
    ]
  ])("names the next change %s", (_, today, detail) => {
    expect(semesterNow(calendars, today).detail).toBe(`Semester 2. ${detail}`)
  })

  it("finds the next weekday off, skipping weekend holidays", () => {
    const next = (today: string) => semesterNow(calendars, today).nextDayOff
    expect(next("2031-02-08")).toEqual({
      when: "in 2 days",
      text: "Long Holiday (in lieu), Mon 10 Feb"
    })
    expect(next("2031-02-10")?.when).toBe("today")
    expect(next("2031-05-01")).toBeUndefined()
  })
})

describe("monthsView", () => {
  const months = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]

  it.each([
    ["2026-07-31", false, "2026-08"],
    ["2026-12-31", false, "2026-12"],
    ["2027-01-01", true, "2026-08"]
  ])("%s", (today, past, openMonth) => {
    expect(monthsView(months, today)).toEqual({ past, openMonth })
  })
})

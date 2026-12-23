import { describe, expect, it } from "vitest"

import { getAllAcademicYearCalendars } from "@/lib/academic-calendar"
import { monthsView } from "@/lib/academic-calendar-days"
import { semesterNow } from "@/lib/semester-now"

const calendars = getAllAcademicYearCalendars().filter(
  (c) => c.academicYear === 2026
)

describe("semesterNow", () => {
  it.each([
    ["2027-01-03", "results", "Semester 2 starts in 8 days"],
    ["2027-01-04", "prepare", "Semester 2 starts in 7 days"],
    ["2027-01-10", "prepare", "Semester 2 starts tomorrow"],
    ["2027-01-11", "addDrop", "Teaching Week 1"],
    ["2027-01-24", "addDrop", "Teaching Week 2"],
    ["2027-01-25", "teaching", "Teaching Week 3"],
    ["2027-03-03", "recess", "Recess week"],
    ["2027-04-19", "exams", "Revision and exam weeks"],
    ["2027-06-11", "results", "Semester break"],
    ["2027-06-12", "prepare", "Semester break"]
  ])("%s is %s", (today, phase, headline) => {
    expect(semesterNow(calendars, today)).toMatchObject({ phase, headline })
  })

  it.each([
    ["2027-02-26", "Recess week starts in 3 days, on Mon 1 Mar."],
    ["2027-02-28", "Recess week starts tomorrow, on Mon 1 Mar."],
    ["2027-03-07", "Classes resume tomorrow, on Mon 8 Mar."],
    ["2027-03-08", "Revision and exams start in 42 days, on Mon 19 Apr."],
    ["2027-05-07", "The exam period ends today, on Fri 7 May."]
  ])("%s names the next change", (today, detail) => {
    expect(semesterNow(calendars, today).detail).toBe(`Semester 2. ${detail}`)
  })

  it("finds the next weekday off, skipping weekend holidays", () => {
    expect(semesterNow(calendars, "2026-12-25").nextDayOff).toEqual({
      when: "today",
      text: "Christmas Day, Fri 25 Dec"
    })
    expect(semesterNow(calendars, "2027-02-05").nextDayOff?.text).toBe(
      "Chinese New Year (in lieu), Mon 8 Feb"
    )
    expect(semesterNow(calendars, "2027-06-01").nextDayOff).toBeUndefined()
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

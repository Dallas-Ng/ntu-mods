import { describe, expect, it } from "vitest"

import { getAcademicYearCalendar } from "@/lib/academic-calendar"
import { calendarCardData } from "@/lib/og/calendar"
import { calendarCard } from "@/lib/og/cards"
import { secondsToSingaporeMidnight } from "@/lib/singapore-time"

const calendars = [getAcademicYearCalendar("2026;1")!]
const months = (today: string) =>
  calendarCardData(calendars, today).months.map((m) => m.month)
const legend = (today: string) => {
  const text = JSON.stringify(
    calendarCard({ ...calendarCardData(calendars, today), logo: "" })
  )
  return ["Today", "Recess", "Revision and exams", "Public holiday"].filter(
    (label) => text.includes(`"${label}"`)
  )
}

describe("the /calendar social card", () => {
  it("shows the month before and after today", () => {
    expect(months("2026-10-15")).toEqual([9, 10, 11])
    expect(months("2027-01-02")).toEqual([12, 1, 2])
  })

  it("puts a semester's last month third", () => {
    expect(months("2026-12-23")).toEqual([10, 11, 12])
    expect(months("2027-05-03")).toEqual([3, 4, 5])
  })

  it("lists only the marks in the three months", () => {
    expect(legend("2026-10-15")).toEqual([
      "Today",
      "Recess",
      "Revision and exams",
      "Public holiday"
    ])
    expect(legend("2027-01-20")).not.toContain("Recess")
    expect(legend("2027-07-20")).toEqual(["Today"])
  })

  it("keeps a copy only until midnight in Singapore", () => {
    const left = (iso: string) => secondsToSingaporeMidnight(new Date(iso))
    expect(left("2026-12-23T15:59:00Z")).toBe(60)
    expect(left("2026-12-23T16:00:00Z")).toBe(86400)
  })
})

import { describe, expect, it } from "vitest"

import CALENDAR from "@/data/api/calendar.json"
import { getSemesterCalendar } from "@/lib/academic-calendar"

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay()

describe("calendar.json", () => {
  it.each(Object.keys(CALENDAR))(
    "AY%s has 13 Monday teaching weeks per semester",
    (year) => {
      for (const sem of ["1", "2"]) {
        const weeks = getSemesterCalendar(`${year};${sem}`)?.teachingWeeks
        expect(Object.keys(weeks ?? {})).toHaveLength(13)
        for (const monday of Object.values(weeks ?? {}))
          expect(day(monday)).toBe(1)
      }
    }
  )

  it("has no calendar for a special term", () => {
    expect(getSemesterCalendar("2026;S")).toBeUndefined()
  })
})

import { vi } from "vitest"

import type {
  AcademicYearCalendar,
  SemesterCalendar
} from "@/lib/academic-calendar"
import { addIsoDays } from "@/lib/academic-calendar-events"

/**
 * A made-up academic year in the shape NTU publishes. Test calendar rules
 * against this, not calendar.json: NTU moving a date must not fail a test.
 */

/** 7 teaching weeks, recess, 6 teaching weeks, then 3 exam weeks. */
const semester = (monday: string): SemesterCalendar => {
  const week = (n: number) => addIsoDays(monday, n * 7)
  const weekdays = (from: number, to = from) => ({
    start: week(from),
    end: addIsoDays(week(to), 4)
  })
  return {
    teachingWeeks: Object.fromEntries(
      Array.from({ length: 13 }, (_, i) => [i + 1, week(i < 7 ? i : i + 1)])
    ),
    recess: weekdays(7),
    revisionAndExams: weekdays(14, 16)
  }
}

export const s1 = semester("2030-08-12")
export const s2 = semester("2031-01-13")

export const calendar: AcademicYearCalendar = {
  academicYear: 2030,
  indicative: false,
  semesters: { "2030;1": s1, "2030;2": s2 },
  noClassDays: [
    { date: "2030-10-16", name: "Semester 1 Holiday" },
    { date: "2031-01-01", name: "Holiday Before Term" },
    // Saturday, Sunday, and the Monday of week 5 in lieu
    { date: "2031-02-08", name: "Long Holiday" },
    { date: "2031-02-09", name: "Long Holiday" },
    { date: "2031-02-10", name: "Long Holiday (replacement holiday)" },
    // Wednesday of week 9
    { date: "2031-03-19", name: "Midweek Holiday" },
    { date: "2031-05-03", name: "Saturday Holiday" }
  ],
  earlyDismissals: [
    { date: "2031-03-18", until: "14:30", name: "Eve of Midweek Holiday" }
  ],
  publicHolidays: [
    { name: "Long Holiday", start: "2031-02-08", end: "2031-02-09" }
  ],
  events: [
    { name: "Orientation", start: "2030-07-22", end: "2030-08-08" },
    {
      name: "Orientation",
      start: "2031-01-06",
      end: "2031-01-10",
      note: "For PG Only"
    },
    // Friday of week 3
    {
      name: "Union Day",
      start: "2031-01-31",
      end: "2031-01-31",
      noClasses: { from: "10:30", to: "14:30" }
    }
  ]
}

/**
 * Loads a module that reads calendar.json, with this year's Semester 2 as the
 * latest semester. Test files share modules (isolate: false in the vitest
 * config), so it starts from a fresh copy and leaves no mock behind.
 */
export const withTestCalendar = async <T>(load: () => Promise<T>) => {
  vi.resetModules()
  vi.doMock("@/data/api/calendar.json", () => ({
    default: { "2030": calendar }
  }))
  vi.doMock("@/lib/semesters", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/semesters")>()),
    latestYear: "2030",
    latestSemester: "2"
  }))
  try {
    return await load()
  } finally {
    vi.doUnmock("@/data/api/calendar.json")
    vi.doUnmock("@/lib/semesters")
    vi.resetModules()
  }
}

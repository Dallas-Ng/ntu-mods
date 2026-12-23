import type { AcademicYearCalendar } from "@/lib/academic-calendar"
import {
  monthGrid,
  monthKey,
  semesterMonths,
  weekLabel
} from "@/lib/academic-calendar-days"
import { formatRangeInYear } from "@/lib/calendar-format"
import type { CalendarCardInput } from "@/lib/og/cards"
import { semesterNow } from "@/lib/semester-now"

/**
 * What the /calendar card shows on `today` ("2026-12-23"): last month, this
 * month and next. In a semester's last month it is the two before and this one,
 * because nothing after it belongs to the semester.
 */
export function calendarCardData(
  calendars: AcademicYearCalendar[],
  today: string
): Omit<CalendarCardInput, "logo"> {
  const semesters = calendars.flatMap((c) => Object.values(c.semesters))
  const [year, month] = today.split("-").map(Number)
  const lastMonth = semesters.some(
    (sem) => semesterMonths(sem).map(monthKey).at(-1) === today.slice(0, 7)
  )
  const first = lastMonth ? month - 2 : month - 1
  const months = [0, 1, 2].map((i) => {
    const date = new Date(Date.UTC(year, first + i - 1, 1))
    const grid = monthGrid(date.getUTCFullYear(), date.getUTCMonth() + 1)
    return {
      month: grid.month,
      weeks: grid.rows.map(({ monday, days }) => ({
        kind: semesters
          .map((sem) => weekLabel(sem, monday)?.kind)
          .find(Boolean),
        days
      }))
    }
  })
  return {
    title: "Academic calendar",
    facts: [
      `Today, ${formatRangeInYear(today, today)}`,
      semesterNow(calendars, today).headline
    ],
    today,
    months,
    holidays: new Set(
      calendars.flatMap((c) => c.noClassDays.map(({ date }) => date))
    )
  }
}

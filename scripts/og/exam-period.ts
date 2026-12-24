import {
  addIsoDays,
  parseUtcDate,
  toIsoDate
} from "@/lib/academic-calendar-events"
import { mondayOf } from "@/lib/academic-calendar-days"
import { formatDayMonth, weekdayShort } from "@/lib/calendar-format"
import { parseDisplayDateUtc } from "@/lib/format"
import type { ExamDay } from "@/lib/og/cards"

/** The most weeks the card has room for. */
const MAX_WEEKS = 4

/**
 * The exam period as whole weeks, from each exam's "26 April 2027". Dates that
 * cannot be read are left out, and so is an exam far from the others: the card
 * shows the weeks in a row with the most exams.
 */
export function examPeriod(dates: string[]): ExamDay[][] {
  const counts = new Map<string, number>()
  for (const date of dates) {
    const ms = parseDisplayDateUtc(date)
    if (Number.isNaN(ms)) continue
    const iso = toIsoDate(new Date(ms))
    counts.set(iso, (counts.get(iso) ?? 0) + 1)
  }
  const mondays = [...new Set([...counts.keys()].map(mondayOf))].sort()
  const windows = mondays.map((monday) => {
    const end = addIsoDays(monday, MAX_WEEKS * 7)
    const days = [...counts.keys()].filter((day) => day >= monday && day < end)
    return { days, exams: days.reduce((sum, day) => sum + counts.get(day)!, 0) }
  })
  // The earliest of the fullest, as a period ends before its window does.
  const { days } = windows.reduce(
    (best, next) => (next.exams > best.exams ? next : best),
    { days: [] as string[], exams: 0 }
  )
  if (days.length === 0) return []
  days.sort()
  const [first, last] = [days[0], days[days.length - 1]]
  const saturday = days.some((day) => parseUtcDate(day).getUTCDay() === 6)
  const weeks: ExamDay[][] = []
  for (let week = mondayOf(first); week <= last; week = addIsoDays(week, 7)) {
    weeks.push(
      Array.from({ length: saturday ? 6 : 5 }, (_, i) => {
        const iso = addIsoDays(week, i)
        return {
          weekday: weekdayShort(iso),
          date: formatDayMonth(iso),
          exams: counts.get(iso) ?? 0
        }
      })
    )
  }
  return weeks
}

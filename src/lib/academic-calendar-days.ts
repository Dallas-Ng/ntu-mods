import type {
  AcademicYearCalendar,
  SemesterCalendar
} from "./academic-calendar"
import {
  addDays,
  parseUtcDate,
  semesterSpan,
  toIsoDate
} from "./academic-calendar-events"
import { compareCodePoints } from "./format"

/**
 * The academic calendar as month grids, the way NTU draws it but with weeks
 * starting on Monday: NTU's teaching weeks run Monday to Friday, so one row is
 * exactly one teaching week (NTU's own Sunday-first grid splits each one).
 */

export type WeekKind = "teaching" | "recess" | "exams"

export interface WeekLabel {
  kind: WeekKind
  /** "1" to "13", "R" for recess, "E" for revision and exams. */
  short: string
  /** "Teaching Week 3", "Recess week", "Revision and exam weeks". */
  long: string
}

export interface DayNote {
  type: "holiday" | "early" | "noClasses" | "event"
  text: string
}

/** Every Monday from Teaching Week 1 to the last exam week, labelled. */
export const semesterWeeks = (
  sem: SemesterCalendar
): (WeekLabel & { monday: string })[] => {
  const first = sem.teachingWeeks["1"]
  if (!first) return []
  const last = sem.revisionAndExams?.end ?? sem.teachingWeeks["13"] ?? first
  const weeks: (WeekLabel & { monday: string })[] = []
  for (
    let monday = parseUtcDate(first);
    toIsoDate(monday) <= last;
    monday = addDays(monday, 7)
  ) {
    const iso = toIsoDate(monday)
    const label = weekLabel(sem, iso)
    if (label) weeks.push({ ...label, monday: iso })
  }
  return weeks
}

/** What kind of week starts on this Monday, if it is in the semester. */
export const weekLabel = (
  sem: SemesterCalendar,
  monday: string
): WeekLabel | undefined => {
  const week = Object.entries(sem.teachingWeeks).find(([, m]) => m === monday)
  if (week)
    return {
      kind: "teaching",
      short: week[0],
      long: `Teaching Week ${week[0]}`
    }
  const friday = toIsoDate(addDays(parseUtcDate(monday), 4))
  if (sem.recess && sem.recess.start <= friday && monday <= sem.recess.end)
    return { kind: "recess", short: "R", long: "Recess week" }
  const exams = sem.revisionAndExams
  if (exams && exams.start <= friday && monday <= exams.end)
    return { kind: "exams", short: "E", long: "Revision and exam weeks" }
  return undefined
}

/** The Monday of the week holding `iso`. */
export const mondayOf = (iso: string) => {
  const date = parseUtcDate(iso)
  return toIsoDate(addDays(date, -((date.getUTCDay() + 6) % 7)))
}

/** What happens on one day: holidays, early dismissals and key events. */
export const dayNotes = (
  calendar: AcademicYearCalendar,
  iso: string
): DayNote[] => {
  const notes: DayNote[] = []
  for (const day of calendar.noClassDays)
    if (day.date === iso)
      notes.push({ type: "holiday", text: `${day.name}: no classes` })
  for (const h of calendar.publicHolidays)
    if (
      h.start <= iso &&
      iso <= h.end &&
      !notes.some((n) => n.text.startsWith(h.name))
    )
      notes.push({ type: "holiday", text: h.name })
  for (const day of calendar.earlyDismissals)
    if (day.date === iso)
      notes.push({
        type: "early",
        text: `${day.name}: classes end at ${day.until}`
      })
  for (const event of calendar.events) {
    if (iso < event.start || iso > event.end) continue
    if (event.noClasses)
      notes.push({
        type: "noClasses",
        text: `${event.name}: no classes ${event.noClasses.from} to ${event.noClasses.to}`
      })
    else
      notes.push({
        type: "event",
        text: event.note ? `${event.name} (${event.note})` : event.name
      })
  }
  return notes
}

export interface MonthGrid {
  year: number
  /** 1 to 12. */
  month: number
  /** Rows of Monday-to-Sunday days; null where the day is in another month. */
  rows: { monday: string; days: (string | null)[] }[]
}

export const monthGrid = (year: number, month: number): MonthGrid => {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const rows: MonthGrid["rows"] = []
  for (
    let monday = addDays(first, -((first.getUTCDay() + 6) % 7));
    monday.getUTCMonth() === month - 1 || monday < first;
    monday = addDays(monday, 7)
  ) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i)
      return day.getUTCMonth() === month - 1 ? toIsoDate(day) : null
    })
    rows.push({ monday: toIsoDate(monday), days })
  }
  return { year, month, rows }
}

/** The months a semester touches, from Teaching Week 1 to the last exam day. */
export const semesterMonths = (sem: SemesterCalendar) => {
  const weeks = semesterWeeks(sem)
  if (weeks.length === 0) return []
  const start = parseUtcDate(weeks[0].monday)
  const end = parseUtcDate(
    sem.revisionAndExams?.end ?? weeks[weeks.length - 1].monday
  )
  const months: MonthGrid[] = []
  for (
    let d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    d <= end;
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
  )
    months.push(monthGrid(d.getUTCFullYear(), d.getUTCMonth() + 1))
  return months
}

/** The marks in the grid and beside each listed date. */
export type DayCategory = WeekKind | "holiday" | "partial" | "event"

/** "Deepavali (replacement holiday)" -> "Deepavali (in lieu)" */
export const holidayName = (name: string) =>
  name.replace("(replacement holiday)", "(in lieu)")

export interface KeyDate {
  start: string
  end: string
  name: string
  category: DayCategory
  /** What it means for classes: "No classes", "Classes end at 14:30". */
  detail?: string
}

/** A semester's recess, exams, holidays, early finishes and events, by date. */
export const keyDates = (
  calendar: AcademicYearCalendar,
  sem: SemesterCalendar
): KeyDate[] => {
  const span = semesterSpan(sem)
  const months = semesterMonths(sem).map(monthKey)
  const dates: KeyDate[] = []
  if (sem.recess)
    dates.push({ ...sem.recess, name: "Recess week", category: "recess" })
  if (sem.revisionAndExams)
    dates.push({
      ...sem.revisionAndExams,
      name: "Revision and exams",
      category: "exams"
    })
  const daysOff = new Set(calendar.noClassDays.map((d) => d.date))
  for (const { date, name } of calendar.noClassDays) {
    const day = parseUtcDate(date)
    const saturday = day.getUTCDay() === 6
    // A holiday that reaches a Sunday is listed by its Monday replacement.
    if (day.getUTCDay() === 0) continue
    if (saturday && daysOff.has(toIsoDate(addDays(day, 1)))) continue
    const inTerm = span && span.start <= date && date <= span.end
    dates.push({
      start: date,
      end: date,
      name: holidayName(name),
      category: "holiday",
      detail: inTerm && !saturday ? "No classes" : "Public holiday"
    })
  }
  for (const { date, name, until } of calendar.earlyDismissals)
    dates.push({
      start: date,
      end: date,
      name,
      category: "partial",
      detail: `Classes end at ${until}`
    })
  for (const { start, end, name, note, noClasses } of calendar.events)
    dates.push({
      start,
      end,
      name,
      category: noClasses ? "partial" : "event",
      detail: noClasses
        ? `No classes ${noClasses.from} to ${noClasses.to}`
        : note
    })

  return dates
    .filter((d) =>
      months.some((m) => d.start.slice(0, 7) <= m && m <= d.end.slice(0, 7))
    )
    .sort((a, b) => compareCodePoints(a.start, b.start))
}

/** "2027-01" for a month grid, the form an ISO date starts with. */
export const monthKey = (grid: Pick<MonthGrid, "year" | "month">) =>
  `${grid.year}-${String(grid.month).padStart(2, "0")}`

/**
 * Whether a semester's last month is over, and the month a phone opens on: this
 * one, or its first outside the semester. The inline script on /calendar
 * repeats this before first paint: keep the two in step.
 */
export const monthsView = (months: string[], today: string) => {
  const month = today.slice(0, 7)
  return {
    past: months.every((m) => m < month),
    openMonth: months.find((m) => m >= month) ?? months[0]
  }
}

import { useHydrated } from "@/hooks/use-hydrated"

import {
  getAllAcademicYearCalendars,
  type AcademicYearCalendar
} from "./academic-calendar"
import { holidayName, mondayOf, weekLabel } from "./academic-calendar-days"
import {
  addIsoDays,
  parseUtcDate,
  semesterName,
  semesterSpan
} from "./academic-calendar-events"
import { formatRangeInYear, weekdayShort } from "./calendar-format"
import { compareCodePoints } from "./format"
import { ADD_DROP_WEEKS } from "./semesters"
import { singaporeToday } from "./singapore-time"

/**
 * Where today falls in the semester: the one place that decides it. The menu,
 * /calendar and anything else that asks should read it from here.
 */

export type CalendarStatus =
  | { kind: "teaching"; semester: string; week: number }
  | { kind: "recess"; semester: string }
  | { kind: "exams"; semester: string }
  | { kind: "between"; next?: { semester: string; start: string } }

/** Where `today` ("2027-01-20") falls in the published calendars. */
export const calendarStatus = (
  calendars: AcademicYearCalendar[],
  today: string
): CalendarStatus => {
  const semesters = calendars
    .flatMap((c) => Object.entries(c.semesters))
    .sort(([a], [b]) => compareCodePoints(a, b))

  for (const [semester, sem] of semesters) {
    const span = semesterSpan(sem)
    if (!span || today < span.start || today > span.end) continue
    const week = weekLabel(sem, mondayOf(today))
    if (week?.kind === "teaching")
      return { kind: "teaching", semester, week: Number(week.short) }
    if (week) return { kind: week.kind, semester }
  }

  const next = semesters
    .map(([code, sem]) => ({ semester: code, start: sem.teachingWeeks["1"] }))
    .find(({ start }) => start && start > today)
  return { kind: "between", ...(next && { next }) }
}

/** What students are busy with, which decides the links /calendar suggests. */
export type SemesterPhase =
  "prepare" | "addDrop" | "teaching" | "recess" | "exams" | "results"

interface SemesterNow {
  phase: SemesterPhase
  /** "Teaching Week 5", "Semester 2 starts in 19 days" */
  headline: string
  /** The next change: "Recess week starts in 12 days, on Mon 1 Mar." */
  detail: string
  /** The next weekday with no classes: "Christmas Day, Fri 25 Dec" */
  nextDayOff?: { when: string; text: string }
}

// NTU expects results and the FGO declaration about a month after exams end.
// NTU publishes no exact dates, so the results links stay up for five weeks,
// or until a week before classes if that is sooner.
const RESULTS_DAYS = 35
const PREPARE_DAYS = 7

/** "Mon 1 Mar" */
const formatDay = (iso: string) => formatRangeInYear(iso, iso)

/** "today", "tomorrow" or "in 19 days" */
const relativeDay = (today: string, date: string) => {
  const days =
    (parseUtcDate(date).getTime() - parseUtcDate(today).getTime()) / 86_400_000
  if (days === 0) return "today"
  if (days === 1) return "tomorrow"
  return `in ${days} days`
}

/** Where `today` falls in the semester, in words, for /calendar. */
export const semesterNow = (
  calendars: AcademicYearCalendar[],
  today: string
): SemesterNow => {
  const status = calendarStatus(calendars, today)
  const dayOff = calendars
    .flatMap((c) => c.noClassDays)
    .find(
      ({ date }) =>
        date >= today && !["Sat", "Sun"].includes(weekdayShort(date))
    )
  const nextDayOff = dayOff && {
    when: relativeDay(today, dayOff.date),
    text: `${holidayName(dayOff.name)}, ${formatDay(dayOff.date)}`
  }
  const on = (date: string) =>
    `${relativeDay(today, date)}, on ${formatDay(date)}.`

  if (status.kind === "between") {
    const { next } = status
    const awaitingResults = calendars
      .flatMap((c) => Object.values(c.semesters))
      .map((sem) => semesterSpan(sem)?.end ?? "")
      .some(
        (end) => end && end < today && today <= addIsoDays(end, RESULTS_DAYS)
      )
    const startsSoon = next && today >= addIsoDays(next.start, -PREPARE_DAYS)
    return {
      phase: awaitingResults && !startsSoon ? "results" : "prepare",
      nextDayOff,
      headline: next
        ? `${semesterName(next.semester)} starts ${relativeDay(today, next.start)}`
        : "Semester break",
      detail: next
        ? `Teaching Week 1 begins on ${formatDay(next.start)}.`
        : "NTU has not published the next semester's dates yet."
    }
  }

  const { recess, revisionAndExams: exams } = calendars.find(
    (c) => status.semester in c.semesters
  )!.semesters[status.semester]
  const describe = (phase: SemesterPhase, headline: string, next = "") => ({
    phase,
    nextDayOff,
    headline,
    detail: `${semesterName(status.semester)}. ${next}`.trim()
  })

  if (status.kind === "recess")
    return describe(
      "recess",
      "Recess week",
      recess && `Classes resume ${on(addIsoDays(recess.start, 7))}`
    )
  if (status.kind === "exams")
    return describe(
      "exams",
      "Revision and exam weeks",
      exams && `The exam period ends ${on(exams.end)}`
    )
  return describe(
    status.week <= ADD_DROP_WEEKS ? "addDrop" : "teaching",
    `Teaching Week ${status.week}`,
    recess && recess.start > today
      ? `Recess week starts ${on(recess.start)}`
      : exams && `Revision and exams start ${on(exams.start)}`
  )
}

/** Undefined until the browser knows the date: /calendar is prerendered. */
export const useSemesterNow = () =>
  useHydrated()
    ? semesterNow(getAllAcademicYearCalendars(), singaporeToday())
    : undefined

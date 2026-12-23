import type { AcademicYearCalendar } from "./academic-calendar"
import {
  addDays,
  calendarStatus,
  parseUtcDate,
  semesterName,
  semesterSpan,
  toIsoDate
} from "./academic-calendar-events"
import { holidayName } from "./academic-calendar-days"
import { formatRangeInYear, weekdayShort } from "./calendar-format"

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

const ADD_DROP_WEEKS = 2
// NTU expects results and the FGO declaration about a month after exams end.
// NTU publishes no exact dates, so the results links stay up for five weeks,
// or until a week before classes if that is sooner.
const RESULTS_DAYS = 35
const PREPARE_DAYS = 7

const shift = (iso: string, days: number) =>
  toIsoDate(addDays(parseUtcDate(iso), days))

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
      .some((end) => end && end < today && today <= shift(end, RESULTS_DAYS))
    const startsSoon = next && today >= shift(next.start, -PREPARE_DAYS)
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
      recess && `Classes resume ${on(shift(recess.start, 7))}`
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

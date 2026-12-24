import { TRUN_DAY_MAP } from "@/lib/module-constants"
import {
  compareClasses,
  compareExams,
  type ClassChange,
  type TimetableChange
} from "@/lib/timetable-changes"

/** Puts what NTU changed into sentences a student can read at a glance. */

export interface ChangeText {
  about: "time" | "exam" | "class" | "venue" | "weeks" | "group"
  /** "Your tutorial moved to Tuesday, 9.30 am" */
  now: string
  /** "It was Monday, 1.30 pm." */
  was?: string
}

/** The most disruptive change is the one to read first. */
const ORDER: ChangeText["about"][] = [
  "time",
  "exam",
  "class",
  "venue",
  "weeks",
  "group"
]

const DAYS: Record<string, string> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday"
}

/** "1330" to "1.30 pm", the way NTU writes exam times. */
export const clock = (time: string) => {
  const match = /^(\d{2})(\d{2})$/.exec(time)
  if (!match) return time
  const hour = Number(match[1])
  return `${hour % 12 || 12}.${match[2]} ${hour < 12 ? "am" : "pm"}`
}

/** Splits "Mon 1330-1420". A class with no day is an online one. */
const parseTime = (time: string) => {
  const [, day, start, end] = /^(\w{3}) (\d{4})-(\d{4})$/.exec(time) ?? []
  return { day: DAYS[day], start: clock(start ?? ""), end: clock(end ?? "") }
}

const when = (time: string) => {
  const { day, start } = parseTime(time)
  if (day) return `${day}, ${start}`
  return time === "Online" ? "online" : time
}

/** Type names are capitalised, but a code such as "PRJ" stays as it is. */
const typeName = (type: string) =>
  /[a-z]/.test(type) ? type.toLowerCase() : type

const inVenue = (venue: string) =>
  venue === "ONLINE" ? "online" : `in ${venue}`

const inWeeks = (weeks: string) =>
  weeks.startsWith("Wk") ? `in weeks ${weeks.slice(2)}` : weeks.toLowerCase()

const describeMove = (type: string, was: string, now: string): ChangeText => {
  const from = parseTime(was)
  const to = parseTime(now)
  if (from.day && from.day === to.day && from.start === to.start)
    return {
      about: "time",
      now: `Your ${to.day} ${type} now ends at ${to.end}`,
      was: `It ended at ${from.end}.`
    }
  return {
    about: "time",
    now: to.day
      ? `Your ${type} moved to ${when(now)}`
      : `Your ${type} is now ${when(now)}`,
    was: `It was ${when(was)}.`
  }
}

const describeClass = (change: ClassChange): ChangeText[] => {
  const type = typeName(change.type)
  const time = when(change.time)
  const on = parseTime(change.time).day ? `on ${time}` : time
  if (change.status === "added")
    return [{ about: "class", now: `You have a new ${type} ${on}` }]
  if (change.status === "removed")
    return [{ about: "class", now: `Your ${type} ${on} was removed` }]

  const moved = change.fields.some(({ label }) => label === "Time")
  const day = parseTime(change.time).day
  // The day tells two classes of one type apart, unless it is news itself.
  const name = `Your ${!moved && day ? `${day} ` : ""}${type}`
  return change.fields.map(({ label, was, now }): ChangeText => {
    if (label === "Time") return describeMove(type, was, now)
    if (label === "Venue") {
      if (now === "None")
        return { about: "venue", now: `${name} is no longer ${inVenue(was)}` }
      return {
        about: "venue",
        now: `${name} is now ${inVenue(now)}`,
        was: was === "None" ? undefined : `It was ${inVenue(was)}.`
      }
    }
    if (label === "Weeks")
      return {
        about: "weeks",
        now: `${name} now runs ${inWeeks(now)}`,
        was: `It ran ${inWeeks(was)}.`
      }
    return {
      about: "group",
      now: `${name} group is now ${now}`,
      was: `It was ${was}.`
    }
  })
}

const describeExam = ({
  was,
  now
}: NonNullable<TimetableChange["exam"]>): ChangeText => {
  const text = compareExams(was, now)
  if (!now) return { about: "exam", now: "Your exam was removed" }
  if (!was) return { about: "exam", now: `You have an exam on ${text.now}` }
  return {
    about: "exam",
    now: `Your exam is now ${text.now}`,
    was: `It was ${text.was}.`
  }
}

export const describeChange = ({
  was,
  now,
  exam
}: TimetableChange): ChangeText[] =>
  [
    ...compareClasses(was, now).flatMap(describeClass),
    ...(exam ? [describeExam(exam)] : [])
  ].toSorted((a, b) => ORDER.indexOf(a.about) - ORDER.indexOf(b.about))

/**
 * One screen per course, except that rooms alone are not worth a screen each.
 * What needs an answer comes first, and rooms come last.
 */
export function groupIntoSteps(changes: TimetableChange[]) {
  const kinds: TimetableChange["kind"][] = [
    "index-gone",
    "course-gone",
    "updated"
  ]
  const isVenueOnly = (change: TimetableChange) =>
    change.kind === "updated" &&
    describeChange(change).every(({ about }) => about === "venue")

  const venues = changes.filter(isVenueOnly)
  const steps = changes
    .filter((change) => !venues.includes(change))
    .toSorted((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind))
    .map((change) => [change])
  return venues.length > 0 ? [...steps, venues] : steps
}

/**
 * What tells one index from another: its tutorials and labs, or its lectures
 * when it has nothing else.
 */
export const describeIndex = (
  slots: { type: string; day: number; time: string }[]
) => {
  const own = slots.filter((slot) => !slot.type.includes("LEC"))
  const times = (own.length ? own : slots)
    .toSorted((a, b) => a.day - b.day || a.time.localeCompare(b.time))
    .map(({ day, time }) =>
      day
        ? `${(TRUN_DAY_MAP as Record<number, string>)[day] ?? ""} ${clock(time.split("-")[0])}`
        : "Online"
    )
  return [...new Set(times)].join(", ")
}

import {
  acceptClass,
  examLabel,
  hasIndexes,
  toSlot,
  type AcceptedClasses,
  type AcceptedSlot,
  type TimetableData
} from "@/lib/accepted-classes"
import { timeslotsOverlap } from "@/lib/generate-timetable-combinations"
import { COURSE_TYPE, TRUN_DAY_MAP } from "@/lib/module-constants"
import {
  parseTeachingWeeks,
  TOTAL_TEACHING_WEEKS,
  weeksOverlap
} from "@/lib/teaching-weeks"

/**
 * Compares a saved plan with the published data. A plan only stores index
 * numbers, so the classes behind them can change without the student noticing.
 * Each plan therefore also keeps the classes the student last accepted, and a
 * difference has to be reviewed before it is accepted.
 */

export interface TimetableChange {
  moduleKey: string
  indexKey: string
  /** "index-back": was gone, kept by the student, and is offered again. */
  kind: "updated" | "index-gone" | "course-gone" | "index-back"
  /** Every class as last accepted, so a class is compared as a whole. */
  was: AcceptedSlot[]
  /** Every class as it is now. */
  now: AcceptedSlot[]
  exam?: { was: string | null; now: string | null }
}

export type ChangeChoice =
  | { action: "keep" }
  | { action: "remove" }
  /** No index yet: the student chose to switch but has not picked one. */
  | { action: "switch"; index?: string }

/**
 * A failed or missing file reads as empty. Nothing can be concluded from that,
 * least of all that every course was dropped.
 */
export const hasTimetableData = (data: TimetableData) =>
  Object.keys(data.indexes).length > 0

/** The accepted entry, if it is about the index the plan holds now. */
const currentEntry = (
  accepted: AcceptedClasses | undefined,
  data: TimetableData,
  moduleKey: string,
  indexKey: string
) => {
  const entry = accepted?.[moduleKey]
  return entry?.index === indexKey && entry.semester === data.semester
    ? entry
    : undefined
}

/**
 * How much of a plan today's data can speak for.
 *
 * - "skip": built for an earlier semester. The semester notice covers it.
 * - "partial": an earlier semester's plan the student has since brought up to
 *   date by hand. What is missing from it is old, not dropped.
 * - "adopt": tagged for this semester when tags were introduced, but never seen
 *   here and mostly missing, so in truth it is older. Its missing courses are
 *   taken as known instead of being asked about one by one.
 */
const planScope = (
  timetable: Timetable,
  accepted: AcceptedClasses | undefined,
  data: TimetableData,
  isOldPlan: boolean
): "full" | "partial" | "adopt" | "skip" => {
  const plan = Object.entries(timetable)
  const missing = plan.filter(([m, i]) => !data.indexes[m]?.[i]).length
  const mostlyMissing = missing * 2 >= plan.length
  if (isOldPlan) return mostlyMissing ? "skip" : "partial"
  const unseen = plan.filter(
    ([m, i]) => !data.indexes[m]?.[i] && !currentEntry(accepted, data, m, i)
  ).length
  return unseen >= 3 && unseen * 2 >= plan.length ? "adopt" : "full"
}

export function findTimetableChanges(
  timetable: Timetable,
  accepted: AcceptedClasses | undefined,
  data: TimetableData,
  isOldPlan = false
): TimetableChange[] {
  if (!hasTimetableData(data)) return []
  const scope = planScope(timetable, accepted, data, isOldPlan)
  if (scope === "skip") return []
  const changes: TimetableChange[] = []

  for (const [moduleKey, indexKey] of Object.entries(timetable)) {
    const entry = currentEntry(accepted, data, moduleKey, indexKey)
    const live = data.indexes[moduleKey]?.[indexKey]?.map(toSlot)

    const examNow = examLabel(data, moduleKey)
    const exam =
      entry?.exam !== undefined &&
      examNow !== undefined &&
      entry.exam !== examNow
        ? { was: entry.exam, now: examNow }
        : undefined
    const base = { moduleKey, indexKey, was: entry?.slots ?? [], exam }

    if (!live) {
      const missing = hasIndexes(data, moduleKey) ? "index" : "course"
      if (!entry && scope !== "full") continue
      // Already reviewed and kept, unless a dropped course now has other
      // indexes to pick from.
      if (entry?.gone && !(entry.gone === "course" && missing === "index"))
        continue
      changes.push({ ...base, kind: `${missing}-gone`, now: [] })
      continue
    }

    // Never accepted: added or switched by the student just now.
    if (!entry) continue

    if (entry.gone) changes.push({ ...base, kind: "index-back", now: live })
    // Reordered rows or reworded remarks that mean the same are no news.
    else if (exam || compareClasses(base.was, live).length > 0)
      changes.push({ ...base, kind: "updated", now: live })
  }

  return changes
}

/**
 * Records the classes of anything the student added or switched themselves, and
 * drops entries for modules that left the plan. Entries that differ from the
 * data are kept, because those are the changes still to be reviewed. Returns
 * the same object when there is nothing to record.
 */
export function recordOwnEdits(
  timetable: Timetable,
  accepted: AcceptedClasses | undefined,
  data: TimetableData,
  isOldPlan = false
): AcceptedClasses | undefined {
  if (!hasTimetableData(data)) return accepted
  const scope = planScope(timetable, accepted, data, isOldPlan)
  if (scope === "skip") return accepted
  const next: AcceptedClasses = {}
  let changed = false

  for (const [moduleKey, indexKey] of Object.entries(timetable)) {
    const entry = currentEntry(accepted, data, moduleKey, indexKey)
    if (entry) {
      const exam = examLabel(data, moduleKey)
      if (entry.exam === undefined && exam !== undefined) {
        next[moduleKey] = { ...entry, exam }
        changed = true
      } else {
        next[moduleKey] = entry
      }
    } else if (data.indexes[moduleKey]?.[indexKey] || scope === "adopt") {
      next[moduleKey] = acceptClass(
        data,
        moduleKey,
        indexKey,
        accepted?.[moduleKey]
      )
      changed = true
    }
  }

  const dropped = Object.keys(accepted ?? {}).some((key) => !(key in next))
  return changed || dropped ? next : accepted
}

/** The plan with every choice made so far; unanswered modules stay as is. */
export function applyChoices(
  timetable: Timetable,
  choices: Record<string, ChangeChoice | undefined>
): Timetable {
  const next: Timetable = {}
  for (const [moduleKey, indexKey] of Object.entries(timetable)) {
    const choice = choices[moduleKey]
    if (choice?.action === "remove") continue
    next[moduleKey] =
      choice?.action === "switch" ? (choice.index ?? indexKey) : indexKey
  }
  return next
}

/** Keys in `others` with a class at the same time in a shared teaching week. */
export function findClashes(
  slots: Index[],
  others: Record<string, Index[]>
): string[] {
  return Object.entries(others)
    .filter(([, otherSlots]) =>
      slots.some((a) =>
        otherSlots.some(
          (b) =>
            a.day > 0 &&
            timeslotsOverlap(a, b) &&
            weeksOverlap(
              parseTeachingWeeks(a.remarks),
              parseTeachingWeeks(b.remarks)
            )
        )
      )
    )
    .map(([key]) => key)
}

const shortDay = (day: number) =>
  (TRUN_DAY_MAP as Record<number, string>)[day] ?? ""

const timeOf = (day: number, time: string) =>
  day ? `${shortDay(day)} ${time}` : "Online"

/** [1, 2, 3, 5] to "Wk1-3, 5". */
export const formatWeeks = (weeks: number[]) => {
  if (weeks.length === 0) return "Outside teaching weeks"
  if (weeks.length === TOTAL_TEACHING_WEEKS) return "Every week"
  const ranges: [number, number][] = []
  for (const week of weeks) {
    const last = ranges.at(-1)
    if (last && week === last[1] + 1) last[1] = week
    else ranges.push([week, week])
  }
  return `Wk${ranges.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(", ")}`
}

/** One class as a student thinks of it: NTU lists it once per venue. */
interface ClassSummary {
  type: string
  group: string
  time: string
  venue: string
  /** Teaching weeks of each venue. */
  venues: [venue: string, weeks: string][]
  weeks: string
  /** Rooms by teaching week. */
  rooms: Map<number, string>
}

const listVenues = (venues: ClassSummary["venues"], withWeeks: boolean) =>
  venues
    .map(([venue, weeks]) => (withWeeks ? `${venue} (${weeks})` : venue))
    .join(", ") || "None"

/** NTU writes one room as "RPR SR1" one day and "RPR-SR1" the next. */
const roomKey = (venue: string) => venue.replace(/[\s_-]+/g, "-")
const sameRoom = (a: string, b: string) => roomKey(a) === roomKey(b)

/**
 * Leaves out venues that stay the same. Most classes also have an online week,
 * which would otherwise bury the room that did change.
 */
const compareVenues = (old: ClassSummary, next: ClassSummary) => {
  const without = (from: ClassSummary, other: ClassSummary) =>
    from.venues.filter(
      ([venue, weeks]) =>
        !other.venues.some(([v, w]) => sameRoom(v, venue) && w === weeks)
    )
  const was = without(old, next)
  const now = without(next, old)
  const sameWeeks =
    was.length === 1 && now.length === 1 && was[0][1] === now[0][1]
  return {
    was: listVenues(was, !sameWeeks && old.venues.length > 1),
    now: listVenues(now, !sameWeeks && next.venues.length > 1)
  }
}

/** The same rooms, each still used in the weeks both versions run. */
const onlyWeeksChanged = (old: ClassSummary, next: ClassSummary) => {
  const names = ({ venues }: ClassSummary) =>
    venues
      .map(([venue]) => roomKey(venue))
      .sort()
      .join()
  return (
    old.weeks !== next.weeks &&
    names(old) === names(next) &&
    [...old.rooms].every(
      ([week, room]) => (next.rooms.get(week) ?? room) === room
    )
  )
}

const summariseClasses = (slots: AcceptedSlot[]): ClassSummary[] => {
  const classes = new Map<string, AcceptedSlot[]>()
  for (const slot of slots) {
    const key = JSON.stringify(slot.slice(0, 4))
    classes.set(key, [...(classes.get(key) ?? []), slot])
  }
  return [...classes.values()].map((same) => {
    const [type, group, day, time] = same[0]
    const weeksByVenue = new Map<string, Set<number>>()
    for (const [, , , , venue, remarks] of same) {
      const weeks = weeksByVenue.get(venue) ?? new Set()
      for (const week of parseTeachingWeeks(remarks)) weeks.add(week)
      weeksByVenue.set(venue, weeks)
    }
    const sorted = (weeks: Iterable<number>) =>
      [...new Set(weeks)].sort((a, b) => a - b)
    const venues = [...weeksByVenue].map(([venue, weeks]): [string, string] => [
      venue || "No venue",
      formatWeeks(sorted(weeks))
    ])
    const rooms = new Map<number, string>()
    for (const [venue, weeks] of [...weeksByVenue].sort())
      for (const week of weeks)
        rooms.set(week, `${rooms.get(week) ?? ""}|${roomKey(venue)}`)
    return {
      type,
      group,
      rooms,
      time: timeOf(day, time),
      venue: listVenues(venues, venues.length > 1),
      venues,
      weeks: formatWeeks(
        sorted([...weeksByVenue.values()].flatMap((weeks) => [...weeks]))
      )
    }
  })
}

export interface FieldChange {
  label: string
  was: string
  now: string
}

export interface ClassChange {
  /** "Tutorial" */
  type: string
  /** When the class runs now, or ran if it was removed. */
  time: string
  status: "changed" | "added" | "removed"
  weeks: string
  /** Another class of this type shares the day, so the day is not enough. */
  sharesDay: boolean
  /** Only what differs. Empty for an added or removed class. */
  fields: FieldChange[]
}

/** How to recognise the same class before and after, strictest first. */
const PAIR_BY: ((c: ClassSummary) => string)[] = [
  (c) => `${c.type}|${c.group}|${c.time}`,
  (c) => `${c.type}|${c.time}`,
  (c) => `${c.type}|${c.group}`,
  (c) => c.type
]

const FIELDS = [
  ["Time", "time"],
  ["Venue", "venue"],
  ["Weeks", "weeks"],
  ["Group", "group"]
] as const

/**
 * Pairs each old class with its new version, and keeps only what differs. Empty
 * when a student would see no difference.
 */
export function compareClasses(
  was: AcceptedSlot[],
  now: AcceptedSlot[]
): ClassChange[] {
  const before = summariseClasses(was)
  const after = summariseClasses(now)
  const changes: ClassChange[] = []
  const everyClass = [...before, ...after]
  /** Besides the class itself, in its old and new version. */
  const sharesDay = (own: ClassSummary[]) =>
    everyClass.some(
      (c) =>
        c.type === own[0].type &&
        c.time.slice(0, 3) === own[0].time.slice(0, 3) &&
        !own.some((o) => o.time === c.time && o.group === c.group)
    )
  const typeName = (type: string) =>
    type === "LAB"
      ? "Lab"
      : ((COURSE_TYPE as Record<string, string>)[type] ?? type)

  for (const keyOf of PAIR_BY) {
    // A copy, because matched classes are taken out along the way.
    for (const old of before.slice()) {
      const match = after.findIndex((c) => keyOf(c) === keyOf(old))
      if (match < 0) continue
      const [next] = after.splice(match, 1)
      before.splice(before.indexOf(old), 1)
      const fields = FIELDS.map(([label, key]) => ({
        label,
        ...(key === "venue"
          ? compareVenues(old, next)
          : { was: old[key], now: next[key] })
      })).filter(
        ({ label, was, now }) =>
          was !== now &&
          // Same rooms for other weeks: the weeks already say so.
          !(label === "Venue" && onlyWeeksChanged(old, next))
      )
      if (fields.length > 0)
        changes.push({
          type: typeName(next.type),
          time: next.time,
          status: "changed",
          weeks: next.weeks,
          sharesDay: sharesDay([next, old]),
          fields
        })
    }
  }

  const rest = (classes: ClassSummary[], status: "added" | "removed") =>
    classes.map((own) => ({
      type: typeName(own.type),
      time: own.time,
      status,
      weeks: own.weeks,
      sharesDay: sharesDay([own]),
      fields: []
    }))
  return [...changes, ...rest(after, "added"), ...rest(before, "removed")]
}

/** The part of an exam that moved: its date, its time, or both. */
export function compareExams(was: string | null, now: string | null) {
  // The year never tells two exams of one semester apart.
  const split = (exam: string) => exam.replace(/ \d{4}, /, ", ").split(", ")
  if (was && now) {
    const [wasDate, wasTime] = split(was)
    const [nowDate, nowTime] = split(now)
    if (wasTime === nowTime) return { was: wasDate, now: nowDate }
    if (wasDate === nowDate) return { was: wasTime, now: nowTime }
  }
  const label = (exam: string | null) =>
    exam ? split(exam).join(", ") : "none"
  return { was: label(was), now: label(now) }
}

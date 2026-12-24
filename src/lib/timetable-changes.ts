import { timeslotsOverlap } from "@/lib/generate-timetable-combinations"
import { TRUN_DAY_MAP } from "@/lib/module-constants"
import { parseTeachingWeeks, weeksOverlap } from "@/lib/teaching-weeks"

/**
 * Compares a saved plan with the published data. A plan only stores index
 * numbers, so the classes behind them can change without the student noticing.
 * Each plan therefore also keeps the classes the student last accepted, and a
 * difference has to be reviewed before it is accepted.
 */

/** Type, group, day, time, venue, remarks. A tuple keeps localStorage small. */
export type AcceptedSlot = [
  type: string,
  group: string,
  day: number,
  time: string,
  venue: string,
  remarks: string
]

export interface AcceptedClass {
  semester: string
  index: string
  /** Null when the index was gone and the student chose to keep it anyway. */
  slots: AcceptedSlot[] | null
  /** Null when the course had no exam; absent when exams were not loaded. */
  exam?: string | null
}

export type AcceptedClasses = Record<string, AcceptedClass>

export interface TimetableData {
  semester: string
  indexes: Record<string, Indexes>
  exams: Record<string, Exam>
}

export interface TimetableChange {
  moduleKey: string
  indexKey: string
  kind: "updated" | "index-gone" | "course-gone"
  /** Classes that are no longer there. */
  was: AcceptedSlot[]
  /** Classes that replaced them. */
  now: AcceptedSlot[]
  exam?: { was: string | null; now: string | null }
}

export type ChangeChoice =
  | { action: "keep" }
  | { action: "remove" }
  | { action: "switch"; index: string }

/**
 * A failed or missing file reads as empty. Nothing can be concluded from that,
 * least of all that every course was dropped.
 */
export const hasTimetableData = (data: TimetableData) =>
  Object.keys(data.indexes).length > 0

const toSlot = (slot: Index): AcceptedSlot => [
  slot.type,
  slot.group,
  slot.day,
  slot.time,
  slot.venue,
  slot.remarks
]

const examLabel = (
  data: TimetableData,
  moduleKey: string
): string | null | undefined => {
  if (Object.keys(data.exams).length === 0) return undefined
  const exam = data.exams[moduleKey]
  return exam ? `${exam.date}, ${exam.start_time} - ${exam.end_time}` : null
}

export const acceptClass = (
  data: TimetableData,
  moduleKey: string,
  indexKey: string
): AcceptedClass => {
  const slots = data.indexes[moduleKey]?.[indexKey]
  const exam = examLabel(data, moduleKey)
  return {
    semester: data.semester,
    index: indexKey,
    slots: slots ? slots.map(toSlot) : null,
    ...(exam === undefined ? {} : { exam })
  }
}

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

/** Slots of `a` that are not in `b`, whatever order NTU lists them in. */
const without = (a: AcceptedSlot[], b: AcceptedSlot[]) => {
  const keys = new Set(b.map((slot) => JSON.stringify(slot)))
  return a.filter((slot) => !keys.has(JSON.stringify(slot)))
}

export function findTimetableChanges(
  timetable: Timetable,
  accepted: AcceptedClasses | undefined,
  data: TimetableData
): TimetableChange[] {
  if (!hasTimetableData(data)) return []
  const changes: TimetableChange[] = []

  for (const [moduleKey, indexKey] of Object.entries(timetable)) {
    const entry = currentEntry(accepted, data, moduleKey, indexKey)
    const moduleIndexes = data.indexes[moduleKey]
    const live = moduleIndexes?.[indexKey]?.map(toSlot)

    const examNow = examLabel(data, moduleKey)
    const exam =
      entry?.exam !== undefined &&
      examNow !== undefined &&
      entry.exam !== examNow
        ? { was: entry.exam, now: examNow }
        : undefined

    if (!live) {
      // Already reviewed and kept.
      if (entry?.slots === null && !exam) continue
      changes.push({
        moduleKey,
        indexKey,
        kind:
          Object.keys(moduleIndexes ?? {}).length > 0
            ? "index-gone"
            : "course-gone",
        was: entry?.slots ?? [],
        now: [],
        exam
      })
      continue
    }

    // Never accepted: added or switched by the student just now.
    if (!entry) continue

    const was = without(entry.slots ?? [], live)
    const now = without(live, entry.slots ?? [])
    if (was.length || now.length || exam)
      changes.push({ moduleKey, indexKey, kind: "updated", was, now, exam })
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
  data: TimetableData
): AcceptedClasses | undefined {
  if (!hasTimetableData(data)) return accepted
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
    } else if (data.indexes[moduleKey]?.[indexKey]) {
      next[moduleKey] = acceptClass(data, moduleKey, indexKey)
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
    next[moduleKey] = choice?.action === "switch" ? choice.index : indexKey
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

/** "Mon 1430-1520 · LEC · LT2A · Wk1-9,11-13" */
export const describeSlot = ([
  type,
  ,
  day,
  time,
  venue,
  remarks
]: AcceptedSlot) =>
  [
    day ? `${shortDay(day)} ${time}` : "Online",
    type,
    venue,
    remarks.replace(/^Teaching /, "")
  ]
    .filter(Boolean)
    .join(" · ")

/**
 * What tells one index from another: its tutorials and labs, or its lectures
 * when it has nothing else.
 */
export const describeIndex = (slots: Index[]) => {
  const own = slots.filter((slot) => !slot.type.includes("LEC"))
  const times = (own.length ? own : slots).map((slot) =>
    slot.day ? `${shortDay(slot.day)} ${slot.time.split("-")[0]}` : "Online"
  )
  return [...new Set(times)].join(", ")
}

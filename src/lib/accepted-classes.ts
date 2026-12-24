/**
 * The record of what a student last saw of each class in a plan. Kept apart
 * from the comparison in timetable-changes.ts, which the course pages, where
 * classes are also added, have no use for.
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
  /** As last seen on offer. Null when the student never saw it on offer. */
  slots: AcceptedSlot[] | null
  /** What was missing when the student chose to keep it anyway. */
  gone?: "index" | "course"
  /** Null when the course had no exam; absent when exams were not loaded. */
  exam?: string | null
}

export type AcceptedClasses = Record<string, AcceptedClass>

export interface TimetableData {
  semester: string
  indexes: Record<string, Indexes>
  exams: Record<string, Exam>
}

export const hasIndexes = (data: TimetableData, moduleKey: string) =>
  Object.keys(data.indexes[moduleKey] ?? {}).length > 0

export const toSlot = (slot: Index): AcceptedSlot => [
  slot.type,
  slot.group,
  slot.day,
  slot.time,
  slot.venue,
  slot.remarks
]

export const examLabel = (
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
  indexKey: string,
  /** What was accepted before, for whatever today's data cannot tell. */
  previous?: AcceptedClass
): AcceptedClass => {
  const known = previous?.semester === data.semester ? previous : undefined
  const slots = data.indexes[moduleKey]?.[indexKey]
  // An exam belongs to the course, so it outlives a change of index.
  const loaded = examLabel(data, moduleKey)
  const exam = loaded === undefined ? known?.exam : loaded
  return {
    semester: data.semester,
    index: indexKey,
    ...(slots
      ? { slots: slots.map(toSlot) }
      : {
          slots: known?.index === indexKey ? known.slots : null,
          gone: hasIndexes(data, moduleKey) ? "index" : "course"
        }),
    ...(exam === undefined ? {} : { exam })
  }
}

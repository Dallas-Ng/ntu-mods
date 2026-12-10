import { parseTeachingWeeks } from "./teaching-weeks"

export const WORKLOAD_TYPES = [
  "lec",
  "des",
  "lab",
  "prj",
  "sem",
  "tut"
] as const
export type WorkloadType = (typeof WORKLOAD_TYPES)[number]

export interface ModuleWorkload {
  /** Average class hours per teaching week, to the nearest half hour. */
  totalHours: number
  /** The same average split by class type (LEC/STUDIO counts as LEC). */
  byType: Record<WorkloadType, number>
  /** Fewest and most hours in any one week the module runs. */
  minHours: number
  maxHours: number
  /** The index lists classes, but none of them in a teaching week. */
  outsideTeachingWeeks: boolean
}

// Sums stay in whole 30-minute units, so a tie such as 3.25 hrs always rounds
// up instead of drifting either way with floating point
/**
 * Weekly class hours of a module, from the slots of one of its indexes.
 *
 * NTU lists one class several times when its venue or weeks change: a seminar
 * in a room for "Teaching Wk1-9,11-13" and online for "Teaching Wk10", or a
 * lecture broadcast to two rooms. Those rows are the same weekly class, so rows
 * with the same type, group, day, time and length are merged and their teaching
 * weeks combined. Each class then counts only in the weeks it runs, and the
 * total is averaged over the weeks from the module's first class to its last,
 * so a seminar held in four weeks adds a fraction of its length and a five-week
 * special term is not spread over thirteen weeks.
 */
export const computeModuleWorkload = (slots: Index[]): ModuleWorkload => {
  const classes = new Map<string, { slot: Index; weeks: Set<number> }>()
  for (const slot of slots) {
    const id = [slot.type, slot.group, slot.day, slot.time, slot.duration].join(
      "|"
    )
    const entry = classes.get(id) ?? { slot, weeks: new Set<number>() }
    for (const week of parseTeachingWeeks(slot.remarks)) entry.weeks.add(week)
    classes.set(id, entry)
  }

  const allWeeks = [...classes.values()].flatMap((c) => [...c.weeks])
  const byType = Object.fromEntries(
    WORKLOAD_TYPES.map((t) => [t, 0])
  ) as Record<WorkloadType, number>

  if (allWeeks.length === 0) {
    return {
      totalHours: 0,
      byType,
      minHours: 0,
      maxHours: 0,
      outsideTeachingWeeks: slots.length > 0
    }
  }

  const first = Math.min(...allWeeks)
  const last = Math.max(...allWeeks)
  const span = last - first + 1

  const perWeek = new Map<number, number>()
  let totalSlotWeeks = 0
  const typeSlotWeeks = { ...byType }
  for (const { slot, weeks } of classes.values()) {
    // duration counts 30-minute slots
    const units = slot.duration
    for (const week of weeks) {
      perWeek.set(week, (perWeek.get(week) ?? 0) + units)
    }
    totalSlotWeeks += units * weeks.size
    for (const t of WORKLOAD_TYPES) {
      if (slot.type.includes(t.toUpperCase())) {
        typeSlotWeeks[t] += units * weeks.size
        break
      }
    }
  }

  const weekly: number[] = []
  for (let week = first; week <= last; week++) {
    weekly.push((perWeek.get(week) ?? 0) / 2)
  }

  // Round the total once, then share its half hours out by largest remainder,
  // so the per-type figures always add up to it. Classes of another type
  // (some rows have none) count in the total but get no share of their own.
  const totalUnits = Math.round(totalSlotWeeks / span)
  const otherSlotWeeks =
    totalSlotWeeks - WORKLOAD_TYPES.reduce((a, t) => a + typeSlotWeeks[t], 0)
  const shares = [
    ...WORKLOAD_TYPES.map((t) => ({ t, exact: typeSlotWeeks[t] / span })),
    { t: null, exact: otherSlotWeeks / span }
  ].map((s) => ({ ...s, units: Math.floor(s.exact) }))
  let left = totalUnits - shares.reduce((a, s) => a + s.units, 0)
  for (const s of [...shares].sort(
    (a, b) => b.exact - b.units - (a.exact - a.units)
  )) {
    if (left <= 0) break
    s.units++
    left--
  }
  for (const s of shares) if (s.t) byType[s.t] = s.units / 2

  return {
    totalHours: totalUnits / 2,
    byType,
    minHours: Math.min(...weekly),
    maxHours: Math.max(...weekly),
    outsideTeachingWeeks: false
  }
}

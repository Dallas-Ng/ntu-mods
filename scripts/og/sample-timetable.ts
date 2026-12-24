import {
  generateCombinations,
  timeslotsOverlap
} from "@/lib/generate-timetable-combinations"
import { DEFAULT_GENERATION_CONFIG } from "@/lib/generation-config"
import { getIndexType } from "@/lib/get-index-type"
import { hhmmToMinutes, parseTimeNumber } from "@/lib/parse-time"
import { formatSemesterSlash } from "@/lib/semesters"
import {
  getSemesterExamsData,
  readIndexes,
  semestersWithOfferings
} from "@/lib/server/db/json-source"

/** One class on the timetable card. Times are minutes after midnight. */
export interface TimetableBlock {
  code: string
  type: string
  venue: string
  /** 1 is Monday. */
  day: number
  start: number
  end: number
}

export const TIMETABLE_HOURS = { from: 9, to: 18 }

/**
 * What the search may choose from. Plenty for a full week, and few enough that
 * no data can make a build wait: the search has no time limit.
 */
const MAX_MODULES = 12
const MAX_INDEXES = 8

/** Common first and second year modules, some running in each semester. */
const PLAN =
  "SC1004 SC1005 SC1007 MH1810 MH1812 SC1003 SC1006 SC2001 SC2005 SC2006 SC2002".split(
    " "
  )

/** An index's weekly classes, or null when it would not draw well. */
function weekly(slots: Index[]): Index[] | null {
  const byTime = new Map<string, Index>()
  for (const s of slots) {
    if (!/^\d{4}-\d{4}$/.test(s.time)) return null
    const key = `${s.type}${s.day}${s.time}`
    // The same class is listed again for its online weeks: keep the room.
    if (byTime.has(key) && s.venue === "ONLINE") continue
    byTime.set(key, s)
  }
  const list = [...byTime.values()]
  const fits = list.every(
    (s, i) =>
      s.day >= 1 &&
      s.day <= 5 &&
      s.venue.length <= 10 &&
      !s.venue.startsWith("JOIN") &&
      !list.slice(i + 1).some((other) => timeslotsOverlap(s, other))
  )
  return fits && list.length > 0 ? list : null
}

const toBlock = (code: string, slot: Index): TimetableBlock => {
  const { startTime, endTime } = parseTimeNumber(slot)
  return {
    code,
    type: getIndexType(slot.type),
    venue: slot.venue,
    day: slot.day,
    start: hhmmToMinutes(startTime),
    // Classes end 10 minutes early: 0930-1120 fills two hours.
    end: Math.ceil(hhmmToMinutes(endTime) / 30) * 30
  }
}

/** Every choice of `size` codes, earlier codes first. */
function* choices(codes: string[], size: number): Generator<string[]> {
  if (size === 0) yield []
  for (let i = 0; size > 0 && i <= codes.length - size; i++) {
    for (const rest of choices(codes.slice(i + 1), size - 1)) {
      yield [codes[i], ...rest]
    }
  }
}

/**
 * A clash-free week from the timetable generator: one index each of up to
 * `size` modules, earlier modules first, over as many days as it can. No two
 * have an exam on the same day. Empty when none of the modules is running.
 */
export function sampleTimetable(
  codes: string[],
  indexes: Record<string, Record<string, Index[]>>,
  exams: Record<string, { date: string }>,
  size = 5
): TimetableBlock[] {
  const drawable: typeof indexes = {}
  for (const code of codes) {
    if (Object.keys(drawable).length === MAX_MODULES) break
    const list = Object.entries(indexes[code] ?? {}).flatMap(([key, slots]) => {
      const classes = weekly(slots)
      return classes ? [[key, classes] as const] : []
    })
    if (list.length > 0) {
      drawable[code] = Object.fromEntries(list.slice(0, MAX_INDEXES))
    }
  }
  const running = codes.filter((code) => drawable[code])
  /** Every day each module could have a class on. */
  const classDays = Object.fromEntries(
    running.map((code) => [
      code,
      Object.values(drawable[code]).flatMap((slots) => slots.map((s) => s.day))
    ])
  )
  const config = {
    ...DEFAULT_GENERATION_CONFIG,
    dayStartTime: TIMETABLE_HOURS.from * 100,
    dayEndTime: TIMETABLE_HOURS.to * 100
  }
  for (let count = Math.min(size, running.length); count > 0; count--) {
    let best: TimetableBlock[] = []
    let bestDays = 0
    for (const chosen of choices(running, count)) {
      // Skip what cannot beat the best week so far: trying it is slow.
      const days = new Set(chosen.flatMap((code) => classDays[code]))
      if (days.size <= bestDays) continue
      const examDays = chosen.flatMap((code) => exams[code]?.date ?? [])
      if (new Set(examDays).size < examDays.length) continue
      const { combinations } = generateCombinations(chosen, drawable, config, {
        uniqueTimeslotsOnly: true,
        maxResults: 200,
        // Stopped by the count alone, so every build picks the same week.
        timeBudgetMs: Infinity
      })
      for (const { timetable, daysWithClass } of combinations) {
        if (daysWithClass <= bestDays) continue
        bestDays = daysWithClass
        best = chosen.flatMap((code) =>
          drawable[code][timetable[code]].map((slot) => toBlock(code, slot))
        )
      }
      if (bestDays === 5) break
    }
    if (best.length > 0) return best
  }
  return []
}

let week: ReturnType<typeof planWeek> | undefined
/**
 * A sample week of the newest semester whose classes are out: NTU can list a
 * semester's modules first. Other modules fill in when the planned ones stop
 * running.
 */
export function sampleWeek() {
  week ??= planWeek()
  return week
}

function planWeek() {
  const { year, semester, sem } =
    semestersWithOfferings().find(
      (entry) => Object.keys(readIndexes(entry.sem)).length > 0
    ) ?? semestersWithOfferings()[0]
  const indexes = readIndexes(sem)
  return {
    semester: formatSemesterSlash(year, semester),
    blocks: sampleTimetable(
      [...new Set([...PLAN, ...Object.keys(indexes)])],
      indexes,
      getSemesterExamsData(year, semester)
    )
  }
}

"use client"

import { cn } from "@/lib/utils"
import type { VacancyCounts } from "@/lib/vacancy/parse"
import { Button } from "@/components/ui/button"

import VacancyUpdated from "../vacancy-updated"
import { FilterChip } from "./mods-filter-chips"
import {
  ACTIVE,
  DaysPicker,
  summariseDays,
  summariseTime,
  TimePicker
} from "./mods-filter-shared"

export interface IndexFilters {
  days: number[]
  /** "0830", or "" for no bound. */
  timeStart: string
  timeEnd: string
  hideFull: boolean
}

export const EMPTY_INDEX_FILTERS: IndexFilters = {
  days: [],
  timeStart: "",
  timeEnd: "",
  hideFull: false
}

/** Whether any filter is on, counting Hide full only when NTU lists vacancies. */
export function hasIndexFilters(filters: IndexFilters, hasVacancies: boolean) {
  return (
    (hasVacancies && filters.hideFull) ||
    filters.days.length > 0 ||
    filters.timeStart !== "" ||
    filters.timeEnd !== ""
  )
}

const sessionKey = (s: Index) => `${s.type} ${s.day} ${s.time}`

/**
 * The classes that tell an index apart: every session except those all indexes
 * share (usually the lectures). A module with one index keeps them all.
 */
export function ownSessions(indexes: Record<string, Index[]>) {
  const lists = Object.values(indexes)
  const shared = new Set(
    lists.length > 1
      ? lists[0]
          .map(sessionKey)
          .filter((k) => lists.every((l) => l.some((s) => sessionKey(s) === k)))
      : []
  )
  const out: Record<string, Index[]> = {}
  for (const [key, list] of Object.entries(indexes)) {
    // NTU lists a class once per set of weeks; show each slot once.
    const seen = new Set<string>()
    out[key] = list
      .filter((s) => !shared.has(sessionKey(s)))
      .filter((s) => {
        const k = sessionKey(s)
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time))
  }
  return out
}

/** An index matches when every one of its own classes passes both filters. */
function matchesOwn(sessions: Index[], filters: IndexFilters) {
  const from = filters.timeStart ? Number(filters.timeStart) : undefined
  const to = filters.timeEnd ? Number(filters.timeEnd) : undefined
  if (filters.days.length === 0 && from === undefined && to === undefined) {
    return true
  }
  // An index with nothing but shared classes cannot be told apart by day.
  if (sessions.length === 0) return false
  return sessions.every((s) => {
    if (filters.days.length > 0 && !filters.days.includes(s.day)) return false
    const [start, end] = s.time.split("-").map((v) => parseInt(v))
    return (
      (from === undefined || start >= from) && (to === undefined || end <= to)
    )
  })
}

/**
 * The indexes that pass the filters, with every class kept (shared lectures
 * included) so the timetable grid stays meaningful. Returns the input as-is
 * when no filter is on.
 */
export function filterIndexes(
  indexes: Record<string, Index[]>,
  own: Record<string, Index[]>,
  filters: IndexFilters,
  course: { indexes: Record<string, VacancyCounts> } | null
) {
  if (!hasIndexFilters(filters, Boolean(course))) return indexes
  const out: Record<string, Index[]> = {}
  for (const [key, list] of Object.entries(indexes)) {
    if (course && filters.hideFull && course.indexes[key]?.[0] === 0) continue
    if (!matchesOwn(own[key] ?? [], filters)) continue
    out[key] = list
  }
  return out
}

/** The table's table-view empty state, shared with the filtered timetable. */
export function NoMatchingIndexes({ hasVacancies }: { hasVacancies: boolean }) {
  return (
    <p className="border-border text-muted-foreground rounded-xl border border-dashed p-4 text-center text-sm">
      {hasVacancies
        ? "No indexes match. Try other days, or show full indexes."
        : "No indexes match. Try other days."}
    </p>
  )
}

/** The one filter row that applies to both the table and the timetable. */
export function IndexFilterRow({
  filters,
  onChange,
  hasVacancies,
  showVacancies,
  vacanciesLoading,
  updatedAt
}: {
  filters: IndexFilters
  onChange: (update: (filters: IndexFilters) => IndexFilters) => void
  hasVacancies: boolean
  /** Whether this offering shows vacancy numbers at all. */
  showVacancies: boolean
  /** Whether the vacancy feed has not settled yet. */
  vacanciesLoading: boolean
  /** When the vacancy numbers were fetched, for the "Updated" note. */
  updatedAt: number | null
}) {
  const daysSummary = summariseDays(filters.days)
  const timeSummary = summariseTime(filters.timeStart, filters.timeEnd)
  const setTime = (key: string, value: string) =>
    onChange((f) => ({
      ...f,
      [key === "moduleTimeEnd" ? "timeEnd" : "timeStart"]:
        value === "all" ? "" : value
    }))

  return (
    <div className="flex flex-wrap items-center gap-2">
      <FilterChip
        wide
        label={filters.days.length > 0 ? `Days: ${daysSummary}` : "Days"}
        active={filters.days.length > 0}>
        <DaysPicker
          days={filters.days}
          onChange={(days) => onChange((f) => ({ ...f, days }))}
          hint="Only indexes whose classes are on these days"
        />
      </FilterChip>

      <FilterChip
        wide
        label={timeSummary ? `Time: ${timeSummary}` : "Time"}
        active={Boolean(timeSummary)}>
        <TimePicker
          from={filters.timeStart}
          to={filters.timeEnd}
          onChange={setTime}
          onClear={
            timeSummary
              ? () => onChange((f) => ({ ...f, timeStart: "", timeEnd: "" }))
              : undefined
          }
          hint="Only indexes whose classes are inside this window"
        />
      </FilterChip>

      {showVacancies && (
        <Button
          variant="outline"
          size="sm"
          aria-pressed={filters.hideFull}
          disabled={!hasVacancies}
          className={cn(
            "h-8 shrink-0 rounded-full px-3",
            filters.hideFull && ACTIVE
          )}
          onClick={() => onChange((f) => ({ ...f, hideFull: !f.hideFull }))}>
          Hide full
        </Button>
      )}

      {hasIndexFilters(filters, hasVacancies) && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground h-8 rounded-full px-3"
          onClick={() => onChange(() => EMPTY_INDEX_FILTERS)}>
          Clear all
        </Button>
      )}

      {showVacancies && (
        <VacancyUpdated
          at={updatedAt}
          loading={vacanciesLoading}
          className="ms-auto max-sm:w-full max-sm:justify-end"
        />
      )}
    </div>
  )
}

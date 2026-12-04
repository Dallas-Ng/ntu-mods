"use client"

import { useRef, useState } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"

import { getIndexTypeStyle } from "@/lib/get-index-type-style"
import { TRUN_DAY_MAP } from "@/lib/module-constants"
import { cn } from "@/lib/utils"
import {
  VACANCY_TONE_CLASS,
  vacancyLabel,
  vacancyTone
} from "@/lib/vacancy/format"
import { fillLabel } from "@/lib/vacancy/history"
import type { VacancyCounts } from "@/lib/vacancy/parse"

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from "../ui/tooltip"
import { Skeleton } from "../ui/skeleton"
import { textLinkVariants } from "../ui/text-link"
import { ClassSlotTooltip, IndexDetailsTooltip } from "./class-slot-tooltip"
import { NoMatchingIndexes } from "./mods-index-filters"

/** Rows shown before "Show all". */
const COLLAPSED_ROWS = 10

interface Props {
  /** The offering's classes per index, already filtered. */
  indexes: Record<string, Index[]>
  /** Own classes per index, from the unfiltered list, for the Classes column. */
  own: Record<string, Index[]>
  /** Only the current offering has vacancy numbers to show and sort by. */
  course: { at: number; indexes: Record<string, VacancyCounts> } | null
  /** Whether the Places column and fill note belong on this page at all. */
  showVacancies: boolean
  /** Whether the vacancy feed has not settled yet. */
  vacanciesLoading: boolean
  fillTimes: Record<string, number> | null
}

const dayName = (day: number) =>
  TRUN_DAY_MAP[day as keyof typeof TRUN_DAY_MAP] ?? ""

type SortKey = "index" | "places"

interface Sort {
  key: SortKey
  dir: "asc" | "desc"
}

const DEFAULT_SORT: Sort = { key: "index", dir: "asc" }

type Row = [string, Index[]]

const byIndex = (a: Row, b: Row) =>
  a[0].localeCompare(b[0], "en", { numeric: true })

/** Index ascending, or places left with indexes NTU does not list last. */
function sortRows(rows: Row[], sort: Sort, course: Props["course"]) {
  const sorted = [...rows]
  if (sort.key === "index") {
    sorted.sort((a, b) => (sort.dir === "asc" ? byIndex(a, b) : byIndex(b, a)))
    return sorted
  }
  const places = (row: Row) => course?.indexes[row[0]]?.[0]
  sorted.sort((a, b) => {
    const pa = places(a)
    const pb = places(b)
    if (pa === undefined || pb === undefined) {
      if (pa === undefined && pb === undefined) return byIndex(a, b)
      return pa === undefined ? 1 : -1
    }
    if (pa !== pb) return sort.dir === "desc" ? pb - pa : pa - pb
    return byIndex(a, b)
  })
  return sorted
}

function SortHeader({
  label,
  active,
  direction,
  disabled = false,
  onClick
}: {
  label: string
  active: boolean
  direction: "asc" | "desc"
  disabled?: boolean
  onClick: () => void
}) {
  const Icon = !active ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="hover:bg-accent -m-1 inline-flex items-center gap-1 rounded-md p-1 transition-colors disabled:pointer-events-none disabled:opacity-50">
      {label}
      <Icon className="text-muted-foreground size-3" aria-hidden />
    </button>
  )
}

/**
 * The module's indexes as a table: each index's own classes, and, when NTU's
 * vacancy feed lists the module, the places left, the waitlist and how long it
 * took to fill. Sorting and collapsing live here; the filters live above so
 * they apply to the timetable too.
 */
const ModsIndexesTable = ({
  indexes,
  own,
  course,
  showVacancies,
  vacanciesLoading,
  fillTimes
}: Props) => {
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT)
  const [expanded, setExpanded] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const rows = sortRows(Object.entries(indexes), sort, course)
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS)
  const anyFill = !!course && !!fillTimes && Object.keys(fillTimes).length > 0

  const ariaSort = (key: SortKey): "ascending" | "descending" | "none" =>
    sort.key === key
      ? sort.dir === "asc"
        ? "ascending"
        : "descending"
      : "none"

  const toggleSort = (key: SortKey) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "places" ? "desc" : "asc" }
    )

  const toggleExpanded = () => {
    if (!expanded) {
      setExpanded(true)
      return
    }
    setExpanded(false)
    // Bring the table's top back into view if collapsing left it above it.
    if (rootRef.current && rootRef.current.getBoundingClientRect().top < 0) {
      rootRef.current.scrollIntoView({ block: "start", behavior: "smooth" })
    }
  }

  return (
    <div ref={rootRef} className="scroll-mt-28 space-y-3">
      {rows.length === 0 ? (
        <NoMatchingIndexes hasVacancies={Boolean(course)} />
      ) : (
        <TooltipProvider delayDuration={200}>
          <div className="overflow-x-auto">
            <table className="data-table w-full tabular-nums">
              <thead>
                <tr>
                  <th aria-sort={ariaSort("index")} className="w-px">
                    <SortHeader
                      label="Index"
                      active={sort.key === "index"}
                      direction={sort.dir}
                      onClick={() => toggleSort("index")}
                    />
                  </th>
                  <th>Classes</th>
                  {showVacancies && (
                    <th aria-sort={course ? ariaSort("places") : "none"}>
                      <SortHeader
                        label="Places"
                        active={sort.key === "places"}
                        direction={sort.dir}
                        disabled={!course}
                        onClick={() => toggleSort("places")}
                      />
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map(([index]) => {
                  const counts = course?.indexes[index]
                  const fill = fillTimes?.[index]
                  const waiting = counts !== undefined && counts[1] > 0
                  return (
                    <tr key={index}>
                      <td className="w-px font-medium">
                        <Tooltip>
                          {/* The index number opens the same details for the
                            whole index, shared lectures included. */}
                          <TooltipTrigger
                            type="button"
                            className="hover:bg-accent focus-visible:ring-ring/50 -mx-1 inline-flex items-center rounded-md px-1 py-0.5 whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px]">
                            {index}
                          </TooltipTrigger>
                          <TooltipContent
                            side="top"
                            className="border-border bg-popover text-popover-foreground [&_svg]:fill-popover [&_svg]:bg-popover max-w-56 space-y-1 border text-left shadow-md">
                            <IndexDetailsTooltip
                              indexKey={index}
                              sessions={indexes[index] ?? []}
                              counts={counts}
                              fillMs={fill}
                            />
                          </TooltipContent>
                        </Tooltip>
                      </td>
                      <td>
                        {/* Fixed-width slots, so the same column lines up
                          down the table whatever the day name's width. */}
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {(own[index] ?? []).map((s) => {
                            const style = getIndexTypeStyle(s.type)
                            // The slot is one class per type, day and time; the
                            // tooltip wants every raw session behind it.
                            const sessions = (indexes[index] ?? []).filter(
                              (r) =>
                                r.type === s.type &&
                                r.day === s.day &&
                                r.time === s.time
                            )
                            return (
                              <Tooltip key={`${s.type}-${s.day}-${s.time}`}>
                                {/* The timetable's colours; the slot itself only
                                  gains the accent surface on hover. */}
                                <TooltipTrigger
                                  type="button"
                                  className="hover:bg-accent focus-visible:ring-ring/50 -mx-1 inline-grid grid-cols-[2.75rem_2rem_5.75rem] items-center gap-1.5 rounded-md px-1 py-0.5 whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px]">
                                  <span
                                    className={cn(
                                      "pointer-events-none rounded-full py-0.5 text-center text-xs font-medium",
                                      style.background,
                                      style.text
                                    )}>
                                    {s.type}
                                  </span>
                                  <span>{dayName(s.day)}</span>
                                  <span>{s.time}</span>
                                </TooltipTrigger>
                                <TooltipContent
                                  side="top"
                                  className="border-border bg-popover text-popover-foreground [&_svg]:fill-popover [&_svg]:bg-popover max-w-56 space-y-1 border text-left shadow-md">
                                  <ClassSlotTooltip
                                    indexKey={index}
                                    sessions={sessions}
                                  />
                                </TooltipContent>
                              </Tooltip>
                            )
                          })}
                        </div>
                      </td>
                      {showVacancies && (
                        <td className="w-px sm:min-w-64 sm:whitespace-nowrap">
                          {!course && vacanciesLoading ? (
                            <Skeleton className="h-5 w-20 sm:w-28" />
                          ) : counts ? (
                            <div className="flex flex-col sm:flex-row sm:items-baseline">
                              <span
                                className={cn(
                                  vacancyTone(counts) === "full" &&
                                    "font-medium",
                                  VACANCY_TONE_CLASS[vacancyTone(counts)]
                                )}>
                                {vacancyLabel(counts)}
                              </span>
                              {(waiting || fill !== undefined) && (
                                <p className="text-muted-foreground text-xs">
                                  {/* "Full · 12 waiting · Filled after 2 hr" on
                                    one line from sm, where rows are one line
                                    tall; each detail on its own line below. */}
                                  <span className="whitespace-pre max-sm:hidden">
                                    {" · "}
                                  </span>
                                  {waiting && <span>{counts[1]} waiting</span>}
                                  {waiting && fill !== undefined && (
                                    <span className="whitespace-pre max-sm:hidden">
                                      {" · "}
                                    </span>
                                  )}
                                  {fill !== undefined && (
                                    <span className="max-sm:block">
                                      {fillLabel(fill)}
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-muted-foreground">Not listed</p>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </TooltipProvider>
      )}

      {rows.length > 0 && (rows.length > COLLAPSED_ROWS || showVacancies) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {rows.length > COLLAPSED_ROWS && (
            <button
              type="button"
              className={cn(textLinkVariants({ variant: "action" }), "text-sm")}
              onClick={toggleExpanded}>
              {expanded ? "Show fewer" : `Show all ${rows.length} indexes`}
            </button>
          )}
          {showVacancies && (
            <p
              aria-hidden={!anyFill}
              className={cn(
                "text-muted-foreground text-xs",
                !anyFill && "invisible"
              )}>
              Fill times count from when NTUMods first saw a place free.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default ModsIndexesTable

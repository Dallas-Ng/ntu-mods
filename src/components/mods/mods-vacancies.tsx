"use client"

import { useState } from "react"

import { TRUN_DAY_MAP } from "@/lib/module-constants"
import { cn } from "@/lib/utils"
import { vacancyLabel } from "@/lib/vacancy/format"
import { fillLabel } from "@/lib/vacancy/history"
import { useCourseVacancies } from "@/hooks/use-vacancies"
import { useVacancyHistory } from "@/hooks/use-vacancy-history"

import { Label } from "../ui/label"
import { Switch } from "../ui/switch"
import { textLinkVariants } from "../ui/text-link"
import VacancyUpdated from "../vacancy-updated"
import { SectionHeading } from "../header"
import { ChipGroup } from "./mods-filter-shared"

/** Rows shown before "Show all". */
const COLLAPSED_ROWS = 10

interface Props {
  moduleKey: string
  /** "2026_2": vacancies only show for the semester NTU is registering. */
  semester: string
  /** The offering's classes per index, to show and filter by when they are. */
  indexes: Record<string, Index[]>
}

const sessionKey = (s: Index) => `${s.type} ${s.day} ${s.time}`

/**
 * The classes that tell an index apart: every session except those all indexes
 * share (usually the lectures). A module with one index keeps them all.
 */
function ownSessions(indexes: Record<string, Index[]>) {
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

const dayName = (day: number) =>
  TRUN_DAY_MAP[day as keyof typeof TRUN_DAY_MAP] ?? ""

/**
 * Vacancies per index as a table: the index's own classes, places left, the
 * waitlist, and how long it took to fill. Filter by the days those classes are
 * on, or hide full indexes. From the scheduled sweep of NTU's vacancy page.
 */
const ModsVacancies = ({ moduleKey, semester, indexes }: Props) => {
  const course = useCourseVacancies(moduleKey, semester)
  const fillTimes = useVacancyHistory(moduleKey, semester)
  const [days, setDays] = useState<string[]>([])
  const [hideFull, setHideFull] = useState(false)
  const [expanded, setExpanded] = useState(false)
  if (!course) return null

  const listed = Object.entries(course.indexes)
  if (!listed.length) return null

  const own = ownSessions(indexes)
  const dayOptions = [
    ...new Set(Object.values(own).flatMap((l) => l.map((s) => s.day)))
  ].sort()
  const unlisted = Object.keys(indexes).filter(
    (k) => !(k in course.indexes)
  ).length
  const anyFill = !!fillTimes && Object.keys(fillTimes).length > 0

  // An index matches when every class of its own is on a chosen day.
  const rows = listed.filter(([index, [vacancies]]) => {
    if (hideFull && vacancies === 0) return false
    if (!days.length) return true
    const sessions = own[index] ?? []
    return (
      sessions.length > 0 && sessions.every((s) => days.includes(String(s.day)))
    )
  })
  const filtered = hideFull || days.length > 0
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS)

  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <SectionHeading as="h3">Vacancies</SectionHeading>
        <VacancyUpdated at={course.at} />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {dayOptions.length > 1 && (
          <ChipGroup
            value={days}
            onValueChange={setDays}
            options={dayOptions.map((d) => ({
              value: String(d),
              label: dayName(d)
            }))}
            className="w-auto"
          />
        )}
        <div className="flex items-center gap-2">
          <Switch
            id="vacancies-hide-full"
            checked={hideFull}
            onCheckedChange={setHideFull}
          />
          <Label htmlFor="vacancies-hide-full" className="cursor-pointer">
            Hide full
          </Label>
        </div>
        {filtered && (
          <button
            type="button"
            className={cn(textLinkVariants({ variant: "muted" }), "text-sm")}
            onClick={() => {
              setDays([])
              setHideFull(false)
            }}>
            Clear
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="border-border text-muted-foreground rounded-xl border border-dashed p-4 text-center text-sm">
          No indexes match. Try other days, or show full indexes.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="data-table w-full tabular-nums">
            <thead>
              <tr>
                <th>Index</th>
                <th>Classes</th>
                <th>Places</th>
                {anyFill && <th className="hidden sm:table-cell">Filled</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map(([index, counts]) => {
                const [vacancies, waitlist] = counts
                const fill = fillTimes?.[index]
                return (
                  <tr key={index}>
                    <td className="w-px font-medium">{index}</td>
                    <td>
                      {(own[index] ?? []).map((s, i) => (
                        <span key={i} className="mr-3 inline-block">
                          <span className="text-muted-foreground">
                            {s.type}
                          </span>{" "}
                          {dayName(s.day)} {s.time}
                        </span>
                      ))}
                    </td>
                    <td className="w-px whitespace-nowrap">
                      <p
                        className={cn(
                          vacancies === 0 && "text-destructive font-medium"
                        )}>
                        {vacancyLabel(counts)}
                      </p>
                      {waitlist > 0 && (
                        <p className="text-muted-foreground text-xs">
                          {waitlist} waiting
                        </p>
                      )}
                    </td>
                    {anyFill && (
                      <td className="text-muted-foreground hidden sm:table-cell">
                        {fill !== undefined ? fillLabel(fill) : ""}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {(rows.length > COLLAPSED_ROWS || unlisted > 0 || anyFill) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {rows.length > COLLAPSED_ROWS && (
            <button
              type="button"
              className={cn(textLinkVariants({ variant: "action" }), "text-sm")}
              onClick={() => setExpanded((e) => !e)}>
              {expanded ? "Show fewer" : `Show all ${rows.length} indexes`}
            </button>
          )}
          {(unlisted > 0 || anyFill) && (
            <p className="text-muted-foreground text-xs">
              {anyFill &&
                "Fill times count from when NTUMods first saw a place free. "}
              {unlisted > 0 &&
                `${unlisted} ${unlisted === 1 ? "index is" : "indexes are"} not on NTU's vacancy page.`}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default ModsVacancies

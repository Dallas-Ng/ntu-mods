"use client"

import { useState } from "react"

import { cn } from "@/lib/utils"
import { vacancyLabel } from "@/lib/vacancy/format"
import { fillLabel } from "@/lib/vacancy/history"
import { useCourseVacancies } from "@/hooks/use-vacancies"
import { useVacancyHistory } from "@/hooks/use-vacancy-history"

import { cardVariants } from "../ui/card"
import { textLinkVariants } from "../ui/text-link"
import VacancyUpdated from "../vacancy-updated"

/** Three rows on a wide screen before "Show all". */
const COLLAPSED_TILES = 18

interface Props {
  moduleKey: string
  /** "2026_2": vacancies only show for the semester NTU is registering. */
  semester: string
  /** Every index this offering has, so unlisted ones can be counted. */
  indexKeys: string[]
}

/**
 * Vacancies per index as a grid of small tiles: index, places left, and the
 * waitlist and fill time when there is one. From the scheduled sweep of NTU's
 * vacancy page.
 */
const ModsVacancies = ({ moduleKey, semester, indexKeys }: Props) => {
  const course = useCourseVacancies(moduleKey, semester)
  const fillTimes = useVacancyHistory(moduleKey, semester)
  const [expanded, setExpanded] = useState(false)
  if (!course) return null

  const listed = Object.entries(course.indexes)
  if (!listed.length) return null
  const unlisted = indexKeys.filter((k) => !(k in course.indexes)).length
  const shown = expanded ? listed : listed.slice(0, COLLAPSED_TILES)
  const anyFill = !!fillTimes && Object.keys(fillTimes).length > 0

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium">Vacancies</p>
        <VacancyUpdated at={course.at} />
      </div>

      <ul
        className={cn(
          cardVariants(),
          "grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2 p-2"
        )}>
        {shown.map(([index, counts]) => {
          const [vacancies, waitlist] = counts
          const fill = fillTimes?.[index]
          return (
            <li
              key={index}
              className="bg-background space-y-0.5 rounded-lg px-3 py-2 tabular-nums">
              <p className="text-sm font-medium">{index}</p>
              <p
                className={cn(
                  "text-xs",
                  vacancies === 0 ? "text-destructive" : "text-muted-foreground"
                )}>
                {vacancyLabel(counts)}
              </p>
              {waitlist > 0 && (
                <p className="text-muted-foreground text-xs">
                  {waitlist} waiting
                </p>
              )}
              {fill !== undefined && (
                <p className="text-muted-foreground text-xs">
                  {fillLabel(fill)}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {listed.length > COLLAPSED_TILES && (
          <button
            type="button"
            className={cn(textLinkVariants({ variant: "action" }), "text-sm")}
            onClick={() => setExpanded((e) => !e)}>
            {expanded ? "Show fewer" : `Show all ${listed.length} indexes`}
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
    </div>
  )
}

export default ModsVacancies

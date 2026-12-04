"use client"

import { useState } from "react"

import { durationLabel } from "@/lib/vacancy/history"
import { cn } from "@/lib/utils"
import { useCourseVacancies } from "@/hooks/use-vacancies"
import { useVacancyHistory } from "@/hooks/use-vacancy-history"

import InfoTip from "../timetable/info-tip"
import { textLinkVariants } from "../ui/text-link"
import VacancyUpdated from "../vacancy-updated"

const COLLAPSED_ROWS = 8

interface Props {
  moduleKey: string
  /** "2026_2": vacancies only show for the semester NTU is registering. */
  semester: string
  /** Every index this offering has, so unlisted ones can be counted. */
  indexKeys: string[]
}

/** Vacancies and waitlist per index, from the scheduled sweep of NTU's page. */
const ModsVacancies = ({ moduleKey, semester, indexKeys }: Props) => {
  const course = useCourseVacancies(moduleKey, semester)
  const history = useVacancyHistory(moduleKey, semester)
  const [expanded, setExpanded] = useState(false)
  if (!course) return null

  const listed = Object.entries(course.indexes)
  if (!listed.length) return null
  const unlisted = indexKeys.filter((k) => !(k in course.indexes)).length
  const shown = expanded ? listed : listed.slice(0, COLLAPSED_ROWS)
  const fillTimes = history && Object.keys(history).length > 0 ? history : null

  return (
    <div className="max-w-xl space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium">Vacancies</p>
        <VacancyUpdated at={course.at} />
      </div>

      <table className="data-table w-full tabular-nums">
        <thead>
          <tr>
            <th>Index</th>
            <th>Vacancies</th>
            <th>Waitlist</th>
            {fillTimes && (
              <th>
                Went full
                <InfoTip>
                  How long the index took to fill this registration round, from
                  when NTUMods first saw a place free.
                </InfoTip>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {shown.map(([index, [vacancies, waitlist]]) => {
            const fill = fillTimes?.[index]
            return (
              <tr key={index}>
                <td>{index}</td>
                <td className={cn(vacancies === 0 && "text-destructive")}>
                  {vacancies === 0 ? "Full" : vacancies}
                </td>
                <td>{waitlist}</td>
                {fillTimes && (
                  <td
                    className={cn(
                      fill === undefined && "text-muted-foreground"
                    )}>
                    {fill === undefined ? "-" : `after ${durationLabel(fill)}`}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {listed.length > COLLAPSED_ROWS && (
          <button
            type="button"
            className={cn(textLinkVariants({ variant: "action" }), "text-sm")}
            onClick={() => setExpanded((e) => !e)}>
            {expanded ? "Show fewer" : `Show all ${listed.length} indexes`}
          </button>
        )}
        {unlisted > 0 && (
          <p className="text-muted-foreground text-xs">
            {unlisted} {unlisted === 1 ? "index is" : "indexes are"} not on
            NTU&apos;s vacancy page.
          </p>
        )}
      </div>
    </div>
  )
}

export default ModsVacancies

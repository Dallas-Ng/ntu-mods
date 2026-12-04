"use client"

import { useEffect, useState } from "react"

import { updatedLabel, VACANCY_INFO } from "@/lib/vacancy/format"
import { cn } from "@/lib/utils"

import InfoTip from "./timetable/info-tip"

/**
 * "Updated 4 min ago" for vacancy numbers, with an (i) that says how often they
 * refresh. The label depends on the clock, so it is set after mount and ticks
 * every half minute.
 */
const VacancyUpdated = ({
  at,
  className
}: {
  at: number
  className?: string
}) => {
  const [label, setLabel] = useState<string | null>(null)

  useEffect(() => {
    const tick = () => setLabel(updatedLabel(at, Date.now()))
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [at])

  return (
    <span
      className={cn(
        "text-muted-foreground inline-flex items-center text-xs",
        className
      )}>
      {label}
      <InfoTip title="Vacancies">{VACANCY_INFO}</InfoTip>
    </span>
  )
}

export default VacancyUpdated

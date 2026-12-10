"use client"

import { useEffect, useState } from "react"

import { updatedLabel, VACANCY_INFO } from "@/lib/vacancy/format"
import { cn } from "@/lib/utils"

import { Skeleton } from "./ui/skeleton"
import InfoTip from "./timetable/info-tip"

/**
 * "Updated 4 min ago" for vacancy numbers, with an (i) that says how often they
 * refresh. The label depends on the clock, so it is set after mount and ticks
 * every half minute. The label slot is reserved before then (a skeleton while
 * the feed loads, invisible text for the one frame before the clock fills it),
 * so the filter row never reflows when it appears.
 */
const VacancyUpdated = ({
  at,
  loading = false,
  className
}: {
  at: number | null
  /** The vacancy feed has not settled yet. */
  loading?: boolean
  className?: string
}) => {
  const [label, setLabel] = useState<string | null>(null)

  useEffect(() => {
    if (at === null) return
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
      {loading ? (
        // The same text box the label reserves below, so the (i) stays put.
        <span aria-hidden className="relative">
          <span className="invisible">Updated just now</span>
          <Skeleton className="absolute inset-0" />
        </span>
      ) : at === null ? (
        // The feed settled without this module: keep the slot, show the (i).
        <span className="invisible" aria-hidden>
          Updated just now
        </span>
      ) : (
        <span className={cn(label === null && "invisible")}>
          {label ?? "Updated just now"}
        </span>
      )}
      <InfoTip title="Vacancies">{VACANCY_INFO}</InfoTip>
    </span>
  )
}

export default VacancyUpdated

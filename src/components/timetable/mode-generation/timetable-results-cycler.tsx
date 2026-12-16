"use client"

import { useEffect, useRef } from "react"
import { ChevronLeftIcon, ChevronRightIcon, SaveIcon } from "lucide-react"

import { track } from "@/lib/analytics"
import { usePlanNames } from "@/hooks/use-plan-names"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"

interface Props {
  combinations: GeneratedCombination[]
  currentIndex: number
  onNavigate: (index: number) => void
  onSaveToPlan: (planIndex: number) => void
  truncated?: boolean
  uniqueTimeslotsOnly?: boolean
  duplicatesSkipped?: number
}

const TimetableResultsCycler = ({
  combinations,
  currentIndex,
  onNavigate,
  onSaveToPlan,
  truncated,
  uniqueTimeslotsOnly,
  duplicatesSkipped
}: Props) => {
  const { label } = usePlanNames()
  const stepsRef = useRef(0)
  const lastIndexRef = useRef(0)
  const totalRef = useRef(0)

  // Flush accumulated cycling clicks when the results list resets or the
  // cycler unmounts, so rapid Next/Prev presses produce one analytics event.
  useEffect(
    () => () => {
      if (stepsRef.current > 0) {
        track("generation_result_navigated", {
          steps: stepsRef.current,
          final_index: lastIndexRef.current,
          total: totalRef.current
        })
      }
      stepsRef.current = 0
      lastIndexRef.current = 0
      totalRef.current = 0
    },
    [combinations]
  )

  if (combinations.length === 0) return null

  const current = combinations[currentIndex]

  return (
    <div className="bg-muted flex flex-col gap-2 rounded-lg p-3">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground text-xs">
          {combinations.length}{" "}
          {uniqueTimeslotsOnly ? "unique layout" : "option"}
          {combinations.length !== 1 ? "s" : ""} found
          {truncated && " (there are more: try relaxing constraints)"}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 gap-1 text-xs">
              <SaveIcon className="size-3" />
              Save
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {[0, 1, 2, 3, 4].map((i) => (
              <DropdownMenuItem
                key={i}
                onClick={() => {
                  onSaveToPlan(i)
                  track("timetable_generation_result_saved", {
                    plan_index: i + 1,
                    free_days: current.freeDays,
                    days_with_class: current.daysWithClass,
                    result_index: currentIndex + 1,
                    total_results: combinations.length
                  })
                }}>
                Save to {label(i)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="text-muted-foreground flex gap-3 text-xs">
        <span>
          {current.freeDays} free day{current.freeDays !== 1 ? "s" : ""}
        </span>
        <span>·</span>
        <span>
          {current.daysWithClass} day{current.daysWithClass !== 1 ? "s" : ""}{" "}
          with class
        </span>
      </div>

      {uniqueTimeslotsOnly && !!duplicatesSkipped && (
        <p className="text-muted-foreground text-xs">
          {duplicatesSkipped} same-timeslot variant
          {duplicatesSkipped !== 1 ? "s" : ""} collapsed
        </p>
      )}

      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          disabled={currentIndex === 0}
          onClick={() => {
            onNavigate(currentIndex - 1)
            stepsRef.current += 1
            lastIndexRef.current = currentIndex
            totalRef.current = combinations.length
          }}
          aria-label="Previous combination">
          <ChevronLeftIcon className="size-3" />
        </Button>

        <span className="text-muted-foreground text-xs">
          {currentIndex + 1} / {combinations.length}
        </span>

        <Button
          variant="outline"
          size="sm"
          className="h-7 w-7 p-0"
          disabled={currentIndex === combinations.length - 1}
          onClick={() => {
            onNavigate(currentIndex + 1)
            stepsRef.current += 1
            lastIndexRef.current = currentIndex + 2
            totalRef.current = combinations.length
          }}
          aria-label="Next combination">
          <ChevronRightIcon className="size-3" />
        </Button>
      </div>
    </div>
  )
}

export default TimetableResultsCycler

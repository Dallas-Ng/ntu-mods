import { Fragment } from "react"

import { getIndexTypeStyle } from "@/lib/get-index-type-style"
import { computeModuleWorkload } from "@/lib/module-workload"
import { cn } from "@/lib/utils"

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from "../ui/tooltip"

interface Props {
  indexes: Record<string, Index[]>
}

const ModsWorkloadTable = ({ indexes }: Props) => {
  // Every index of a module shares its lectures and has the same number of
  // tutorials and labs, so the first one stands for them all
  const firstKey = Object.keys(indexes)[0]
  const { totalHours, byType, minHours, maxHours, outsideTeachingWeeks } =
    computeModuleWorkload(firstKey ? indexes[firstKey] : [])
  const varies = minHours !== maxHours

  if (outsideTeachingWeeks) {
    return (
      <p className="text-muted-foreground text-sm">
        No classes are scheduled during teaching weeks.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-bold tracking-tighter">
          {totalHours}
        </span>
        <span className="text-muted-foreground text-sm">
          {varies ? "hrs per week on average" : "hrs per week"}
        </span>
      </div>
      {varies && (
        <p className="text-muted-foreground text-xs">
          {minHours} to {maxHours} hrs, depending on the teaching week
        </p>
      )}
      <div className="flex flex-wrap gap-1 text-sm">
        {Object.entries(byType)
          .filter(([_, v]) => v)
          .map(([key, value], idx) => {
            const indexStyle = getIndexTypeStyle(key.toUpperCase())

            return (
              <Fragment key={idx}>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger>
                      <div className="flex gap-1 text-xs">
                        {Array.from({
                          length: Math.max(1, Math.round(value))
                        }).map((_, i) => (
                          <div
                            key={i}
                            className={cn(
                              indexStyle.background,
                              "rounded-sm px-2 py-1"
                            )}>
                            {key.toUpperCase()}
                          </div>
                        ))}
                      </div>
                    </TooltipTrigger>

                    <TooltipContent>
                      {value} hrs of {key.toUpperCase()}{" "}
                      {varies ? "a week on average" : "each week"}
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </Fragment>
            )
          })}
      </div>
    </div>
  )
}

export default ModsWorkloadTable

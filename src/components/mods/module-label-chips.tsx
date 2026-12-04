import { CalendarOff, LockOpen } from "lucide-react"

import type { ModuleLabel } from "@/lib/module-labels"
import { cn } from "@/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from "@/components/ui/tooltip"

/** The muted chip the category badges use, at 12px. */
const CHIP = "text-muted-foreground rounded-full px-2 py-0.5 text-xs"

const FOCUS_RING =
  "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]"

/**
 * The labels with an icon chip instead of a text chip, so a card keeps them on
 * one line with the category chips. A 12px icon with 4px padding above and
 * below is the same 20px tall as a text chip.
 */
const ICONS: Partial<Record<ModuleLabel["id"], typeof CalendarOff>> = {
  noExam: CalendarOff,
  noPrerequisites: LockOpen
}

/**
 * A module's objective labels as chips. Shared by the /mods cards and the
 * module page's info table, so the two always say the same thing.
 */
export function ModuleLabelChips({
  labels,
  tooltip = true,
  className,
  chipClassName
}: {
  labels: ModuleLabel[]
  /**
   * Radix tooltips need a hydrated island. The module page renders statically,
   * so it turns them off and shows the descriptions as text instead.
   */
  tooltip?: boolean
  className?: string
  /** The fill the caller's surface needs, plus any stacking it has to do. */
  chipClassName?: string
}) {
  if (labels.length === 0) return null

  if (!tooltip) {
    return (
      <div className={cn("flex flex-wrap items-center gap-1", className)}>
        {labels.map((label) => (
          <span key={label.id} className={cn(CHIP, chipClassName)}>
            {label.label}
          </span>
        ))}
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
      <div className={cn("flex flex-wrap items-center gap-1", className)}>
        {labels.map((label) => {
          const Icon = ICONS[label.id]
          return (
            <Tooltip key={label.id}>
              <TooltipTrigger asChild>
                {/* A span, not a button: the card around it is already a link.
                    Focusable so keyboard users get the tooltip too. */}
                {Icon ? (
                  <span
                    role="img"
                    tabIndex={0}
                    aria-label={label.label}
                    className={cn(
                      CHIP,
                      "flex items-center py-1",
                      FOCUS_RING,
                      chipClassName
                    )}>
                    <Icon aria-hidden="true" className="size-3" />
                  </span>
                ) : (
                  <span
                    tabIndex={0}
                    className={cn(CHIP, FOCUS_RING, chipClassName)}>
                    {label.label}
                  </span>
                )}
              </TooltipTrigger>
              {/* The icon alone does not say what it means, so its tooltip
                  repeats the label above the description. */}
              <TooltipContent className="max-w-64 text-pretty">
                {Icon
                  ? `${label.label}: ${label.description}`
                  : label.description}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>
    </TooltipProvider>
  )
}

export default ModuleLabelChips

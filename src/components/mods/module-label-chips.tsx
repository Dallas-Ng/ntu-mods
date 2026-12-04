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
        {labels.map((label) => (
          <Tooltip key={label.id}>
            <TooltipTrigger asChild>
              {/* A span, not a button: the card around it is already a link.
                  Focusable so keyboard users get the tooltip too. */}
              <span
                tabIndex={0}
                className={cn(
                  CHIP,
                  "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                  chipClassName
                )}>
                {label.label}
              </span>
            </TooltipTrigger>
            <TooltipContent>{label.description}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
}

export default ModuleLabelChips

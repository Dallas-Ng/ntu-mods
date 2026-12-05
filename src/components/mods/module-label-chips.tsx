import { BookOpen, Workflow } from "lucide-react"

import type { AllModule } from "@/types/mods"
import type { ModuleLabel } from "@/lib/module-labels"
import { cn } from "@/lib/utils"
import { chipBase } from "@/components/ui/card"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from "@/components/ui/tooltip"

/** The muted chip the category badges use, at 12px. */
const CHIP = cn(chipBase, "text-muted-foreground text-xs")

const FOCUS_RING =
  "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]"

/** A fact about the module itself, marked on cards as an icon chip. */
interface ModuleFact {
  Icon: typeof BookOpen
  /** Fill and icon colour, so the fact never reads as another category chip. */
  tone: string
  label: string
  description: string
}

/**
 * The minority worth marking on a card: most BDEs have no exam and no
 * prerequisites, so those would say nothing. An icon chip with a tooltip keeps
 * the row on one line. A 12px icon with 4px padding above and below is the same
 * 20px tall as a text chip.
 */
function getModuleFacts(
  module: Pick<AllModule, "hasExam" | "noPrerequisites">
): ModuleFact[] {
  const facts: ModuleFact[] = []
  if (module.hasExam) {
    facts.push({
      Icon: BookOpen,
      tone: "bg-warning-subtle text-warning",
      label: "Exam in timetable",
      description:
        "This module is in NTU's official exam timetable for this semester."
    })
  }
  if (!module.noPrerequisites) {
    facts.push({
      Icon: Workflow,
      tone: "bg-warning-subtle text-warning",
      label: "Has prerequisites",
      description:
        "Check the module page for what you need before you register."
    })
  }
  return facts
}

/** The labels a card still shows as text: the facts above cover the rest. */
const textLabels = (labels: ModuleLabel[]) =>
  labels.filter((l) => l.id !== "noExam" && l.id !== "noPrerequisites")

/**
 * A module's objective labels as chips. Shared by the /mods cards and the
 * module page's info table, so the two always say the same thing.
 */
export function ModuleLabelChips({
  labels,
  module,
  tooltip = true,
  className,
  chipClassName
}: {
  labels: ModuleLabel[]
  /**
   * The module's own facts, needed in tooltip mode only: a card marks the
   * minority (an exam, prerequisites) rather than the majority that lack them.
   */
  module?: Pick<AllModule, "hasExam" | "noPrerequisites">
  /**
   * Radix tooltips need a hydrated island. The module page renders statically,
   * so it turns them off and shows every label as text instead.
   */
  tooltip?: boolean
  className?: string
  /** The fill the caller's surface needs, plus any stacking it has to do. */
  chipClassName?: string
}) {
  if (!tooltip) {
    if (labels.length === 0) return null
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

  const facts = module ? getModuleFacts(module) : []
  const remaining = textLabels(labels)
  if (facts.length === 0 && remaining.length === 0) return null

  return (
    <TooltipProvider delayDuration={200}>
      <div className={cn("flex flex-wrap items-center gap-1", className)}>
        {facts.map((fact) => (
          <Tooltip key={fact.label}>
            <TooltipTrigger asChild>
              {/* A span, not a button: the card around it is already a link.
                  Focusable so keyboard users get the tooltip too. */}
              <span
                role="img"
                tabIndex={0}
                aria-label={fact.label}
                className={cn(
                  CHIP,
                  "flex items-center py-1",
                  FOCUS_RING,
                  chipClassName,
                  fact.tone
                )}>
                <fact.Icon aria-hidden="true" className="size-3" />
              </span>
            </TooltipTrigger>
            {/* The icon alone does not say what it means, so its tooltip
                repeats the label above the description. */}
            <TooltipContent className="max-w-64 text-pretty">
              {`${fact.label}: ${fact.description}`}
            </TooltipContent>
          </Tooltip>
        ))}
        {remaining.map((label) => (
          <Tooltip key={label.id}>
            <TooltipTrigger asChild>
              <span
                tabIndex={0}
                className={cn(CHIP, FOCUS_RING, chipClassName)}>
                {label.label}
              </span>
            </TooltipTrigger>
            <TooltipContent className="max-w-64 text-pretty">
              {label.description}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
}

export default ModuleLabelChips

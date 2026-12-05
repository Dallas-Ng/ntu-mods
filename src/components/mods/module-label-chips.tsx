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

/** Amber, so a fact never reads as another grey category chip. */
const FACT_TONE = "bg-warning-subtle text-warning"

/** A fact about the module itself, marked on cards as an icon chip. */
const FACTS = [
  {
    Icon: BookOpen,
    label: "Exam in timetable",
    description:
      "This module is in NTU's official exam timetable for this semester.",
    when: (m: Pick<AllModule, "hasExam">) => m.hasExam === true
  },
  {
    Icon: Workflow,
    label: "Has prerequisites",
    description: "Check the module page for what you need before you register.",
    when: (m: Pick<AllModule, "noPrerequisites">) => m.noPrerequisites !== true
  }
]

/**
 * The minority worth marking: most BDEs have no exam and no prerequisites, so
 * those would say nothing. An icon chip with a tooltip keeps the row on one
 * line.
 */
const getModuleFacts = (
  module: Pick<AllModule, "hasExam" | "noPrerequisites">
) => FACTS.filter(({ when }) => when(module))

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
  // The facts above cover the rest, so only other labels stay as text.
  const remaining = labels.filter(
    (label) => label.id !== "noExam" && label.id !== "noPrerequisites"
  )

  // A focusable span, not a button: the card around it is already a link, and
  // the icon's tooltip repeats the label above the description.
  const chips = [
    ...facts.map((fact) => ({
      key: fact.label,
      tooltip: `${fact.label}: ${fact.description}`,
      chip: (
        <span
          role="img"
          tabIndex={0}
          aria-label={fact.label}
          className={cn(
            CHIP,
            "flex items-center py-1",
            FOCUS_RING,
            chipClassName,
            FACT_TONE
          )}>
          <fact.Icon aria-hidden="true" className="size-3" />
        </span>
      )
    })),
    ...remaining.map((label) => ({
      key: label.id,
      tooltip: label.description,
      chip: (
        <span tabIndex={0} className={cn(CHIP, FOCUS_RING, chipClassName)}>
          {label.label}
        </span>
      )
    }))
  ]

  if (chips.length === 0) return null

  return (
    <TooltipProvider delayDuration={200}>
      <div className={cn("flex flex-wrap items-center gap-1", className)}>
        {chips.map(({ key, tooltip, chip }) => (
          <Tooltip key={key}>
            <TooltipTrigger asChild>{chip}</TooltipTrigger>
            <TooltipContent className="max-w-64 text-pretty">
              {tooltip}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
}

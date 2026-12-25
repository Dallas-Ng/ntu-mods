"use client"

import { useState, type MouseEvent } from "react"
import { useBoundState } from "@/state/bound.state"
import { Eye, EyeOff, Trash2 } from "lucide-react"

import { track } from "@/lib/analytics"
import { getRemarkScope, REMARK_SCOPE_ICON_CLASS } from "@/lib/remark-scope"
import { latestSemester, latestYear } from "@/lib/semesters"
import { cn } from "@/lib/utils"
import {
  VACANCY_TONE_CLASS,
  vacancyLabel,
  vacancyTone
} from "@/lib/vacancy/format"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { useTimetable } from "@/hooks/use-timetable"
import { useCourseVacancies } from "@/hooks/use-vacancies"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from "@/components/ui/accordion"
import { TooltipProvider } from "@/components/ui/tooltip"

import CustomCourseEditor from "./custom-course-editor"
import InfoTip from "./info-tip"
import TimetableGenerationConfig from "./mode-generation/timetable-generation-config"
import TimetableDayRoute from "./timetable-day-route"
import TimetableIndexModifier from "./timetable-index-modifier"
import TimetableModuleColours from "./timetable-module-colours"
import TimetableModulesSelect from "./timetable-modules-select"
import { NoteDiamond } from "@/components/timetable/note-diamond"

interface ModuleRowProps {
  moduleKey: string
  indexKey: string
  isActive: boolean
  /** Hidden from the grid and the map; still registered. */
  hidden: boolean
  onOpenChange: (moduleKey: string) => void
  onRemove: (event: MouseEvent<HTMLButtonElement>, moduleKey: string) => void
  onToggleHide: (
    event: MouseEvent<HTMLButtonElement>,
    moduleKey: string
  ) => void
}

const ModuleRow = ({
  moduleKey,
  indexKey,
  isActive,
  hidden,
  onOpenChange,
  onRemove,
  onToggleHide
}: ModuleRowProps) => {
  const moduleRemark = useBoundState((s) => s.moduleRemarks[moduleKey])
  const indexRemark = useBoundState(
    (s) => s.indexRemarks[`${moduleKey}:${indexKey}`]
  )
  const remarkScope = getRemarkScope(moduleRemark, indexRemark)
  // Vacancies in the chosen index, at a glance; the picker has the rest.
  const counts = useCourseVacancies(
    moduleKey,
    `${latestYear}_${latestSemester}`
  )?.indexes[indexKey]
  const { indexes } = useSeasonIndexes(latestYear, latestSemester)
  // An empty file means the data did not load, not that nothing is offered.
  const notOffered =
    Object.keys(indexes).length > 0 && !indexes[moduleKey]?.[indexKey]

  const rowDiv = (
    <div
      className={cn(
        "hover:bg-accent cursor-pointer pr-3 pl-4 text-sm transition-colors",
        isActive && "bg-muted"
      )}>
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-1">
          <div
            className={cn(
              "w-16 font-medium",
              hidden && "text-muted-foreground"
            )}>
            {moduleKey}
          </div>
          {/* Fixed columns, so every row's diamond and vacancy line up: the
            index, a slot for the note diamond (as on the grid, left of the
            vacancy), then the vacancy. */}
          <div className="text-muted-foreground w-12 text-sm tabular-nums">
            {indexKey}
          </div>
          <span className="flex w-3 shrink-0 justify-center">
            {remarkScope && (
              <NoteDiamond
                role="img"
                aria-label={
                  remarkScope === "module"
                    ? "Has a note (all indexes)"
                    : "Has a note (this index)"
                }
                className={REMARK_SCOPE_ICON_CLASS[remarkScope]}
              />
            )}
          </span>
          {notOffered && (
            <span className="text-destructive text-xs whitespace-nowrap">
              Not offered
            </span>
          )}
          {counts && !notOffered && (
            <span
              className={cn(
                "text-xs whitespace-nowrap tabular-nums",
                VACANCY_TONE_CLASS[vacancyTone(counts)] ??
                  "text-muted-foreground"
              )}>
              {vacancyLabel(counts)}
            </span>
          )}
        </div>

        <div className="flex items-center">
          <TimetableModuleColours moduleKey={moduleKey} indexKey={indexKey} />

          <button
            type="button"
            aria-label={hidden ? `Show ${moduleKey}` : `Hide ${moduleKey}`}
            title={hidden ? `Show ${moduleKey}` : `Hide ${moduleKey}`}
            className="flex size-8 items-center justify-center"
            onClick={(e) => onToggleHide(e, moduleKey)}>
            {hidden ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="text-muted-foreground hover:text-foreground size-4 transition-colors" />
            )}
          </button>
          <button
            type="button"
            aria-label={`Remove ${moduleKey}`}
            className="flex size-8 items-center justify-center"
            onClick={(e) => onRemove(e, moduleKey)}>
            <Trash2 className="text-muted-foreground hover:text-foreground size-4 transition-colors" />
          </button>
        </div>
      </div>
    </div>
  )

  // No hover summary: the diamond marks a note, and the grid's tooltip and the
  // index picker both show it in full.
  return (
    <TimetableIndexModifier
      moduleKey={moduleKey}
      open={isActive}
      onOpenChange={onOpenChange}>
      {rowDiv}
    </TimetableIndexModifier>
  )
}

interface ModifierProps {
  /** Sections side by side (panel below the grid) instead of stacked. */
  horizontal?: boolean
}

const ALL_SECTIONS = ["modules", "custom", "generate"]
const HIDDEN_NONE: string[] = []
const triggerClass =
  "items-center px-4 py-3.5 font-semibold hover:no-underline [&>svg]:translate-y-0"
// A header that is only a title: no chevron, no click.
const fixedTrigger = "pointer-events-none [&>svg]:hidden"

const TimetableModifier = ({ horizontal = false }: ModifierProps) => {
  const [open, setOpen] = useState(ALL_SECTIONS)
  const { timetable, removeItemFromTimetable } = useTimetable()
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const toggleModuleHidden = useBoundState((s) => s.toggleModuleHidden)
  const hiddenList = useBoundState(
    (s) => s.hiddenModules?.[s.timetableIndex] ?? HIDDEN_NONE
  )

  const handleRemoveClick = (
    event: MouseEvent<HTMLButtonElement>,
    moduleKey: string
  ) => {
    event.stopPropagation()
    removeItemFromTimetable(moduleKey)
    track("module_removed", {
      module_code: moduleKey,
      source: "timetable_sidebar"
    })
  }

  const handleHideToggle = (
    event: MouseEvent<HTMLButtonElement>,
    moduleKey: string
  ) => {
    event.stopPropagation()
    const hidden = hiddenList.includes(moduleKey)
    toggleModuleHidden(moduleKey)
    track(hidden ? "module_shown" : "module_hidden", {
      module_code: moduleKey,
      source: "timetable_sidebar"
    })
  }

  const count = Object.keys(timetable).length

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex w-full flex-col">
        {/* Module search: always shown */}
        <div className="relative z-2 mb-3 h-10 w-full shrink-0 rounded-lg">
          <div className="absolute top-0 left-0 w-full">
            <TimetableModulesSelect />
          </div>
        </div>

        {/* No side padding on the card: rows highlight edge to edge. Their text,
          and everything that is not a row, is inset 16px to match the headers. */}
        <div
          className={cn(
            "bg-card panel-border rounded-lg",
            horizontal && "grid grid-cols-4"
          )}>
          <Accordion
            type="multiple"
            // Side by side everything stays open and the headers are plain titles.
            value={horizontal ? ALL_SECTIONS : open}
            onValueChange={(v) => !horizontal && setOpen(v)}
            className={horizontal ? "contents" : undefined}>
            <AccordionItem
              value="modules"
              className={cn(horizontal && "border-b-0")}>
              <AccordionTrigger
                headingAs="h2"
                className={cn(triggerClass, horizontal && fixedTrigger)}
                tabIndex={horizontal ? -1 : undefined}>
                <span className="inline-flex items-center">
                  Registered modules
                  {count > 0 && (
                    <span className="text-muted-foreground ml-1.5 text-xs font-normal tabular-nums">
                      {count}
                    </span>
                  )}
                  <InfoTip title="Registered modules">
                    The modules in this plan. Click one to see its indexes and
                    change it. The eye hides a module from the grid and the map
                    without removing it.
                  </InfoTip>
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <TooltipProvider>
                  <div className="max-h-[40vh] overflow-y-auto">
                    {Object.entries(timetable).map(([moduleKey, indexKey]) => (
                      <ModuleRow
                        key={moduleKey}
                        moduleKey={moduleKey}
                        indexKey={indexKey}
                        isActive={activeKey === moduleKey}
                        hidden={hiddenList.includes(moduleKey)}
                        onOpenChange={setActiveKey}
                        onRemove={handleRemoveClick}
                        onToggleHide={handleHideToggle}
                      />
                    ))}
                  </div>
                </TooltipProvider>

                {count === 0 && (
                  <p className="text-muted-foreground px-4 py-2 text-center text-sm">
                    Add modules using the search above.
                  </p>
                )}
              </AccordionContent>
            </AccordionItem>

            <AccordionItem
              value="custom"
              className={cn(horizontal && "border-b-0 border-l")}>
              <AccordionTrigger
                headingAs="h2"
                className={cn(triggerClass, horizontal && fixedTrigger)}
                tabIndex={horizontal ? -1 : undefined}>
                <span className="inline-flex items-center">
                  Custom blocks
                  <InfoTip title="Custom blocks">
                    Add your own blocks, like CCA, gym or an outside class. They
                    show on the grid and count towards clashes.
                  </InfoTip>
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <CustomCourseEditor />
              </AccordionContent>
            </AccordionItem>

            <AccordionItem
              value="generate"
              className={cn(
                "last:border-b",
                horizontal && "border-b-0 border-l last:border-b-0"
              )}>
              <AccordionTrigger
                headingAs="h2"
                className={cn(triggerClass, horizontal && fixedTrigger)}
                tabIndex={horizontal ? -1 : undefined}>
                <span className="inline-flex items-center">
                  Generate timetable
                  <InfoTip title="Generate timetable">
                    Set your preferences, then build clash-free combinations
                    from your modules.
                  </InfoTip>
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <div
                  // Nothing to generate from: dimmed and out of reach.
                  inert={count === 0}
                  className={cn(
                    "px-4 transition-opacity",
                    count === 0 && "pointer-events-none opacity-50"
                  )}>
                  <TimetableGenerationConfig />
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          {/* The map stays open: same header and divider, no toggle. */}
          <div className={cn(horizontal && "border-l")}>
            <h2 className="px-4 py-3.5 text-sm font-semibold">
              Walking between classes
              <InfoTip title="Walking between classes">
                See your day on the campus map and whether each gap is long
                enough to walk it.
              </InfoTip>
            </h2>
            <div className="pb-3">
              <div
                inert={count === 0}
                className={cn(
                  "px-4 transition-opacity",
                  count === 0 && "pointer-events-none opacity-50"
                )}>
                <TimetableDayRoute />
              </div>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  )
}

export default TimetableModifier

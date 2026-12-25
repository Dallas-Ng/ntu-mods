"use client"

import { memo, useState } from "react"
import { CalendarCheck, CalendarPlus, Check } from "lucide-react"
import { useShallow } from "zustand/react/shallow"

import { track } from "@/lib/analytics"
import { resolveBestIndex } from "@/lib/resolve-best-index"
import { cn } from "@/lib/utils"
import { useBoundState } from "@/state/bound.state"
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"
import { acceptClass } from "@/lib/accepted-classes"
import { usePlanNames } from "@/hooks/use-plan-names"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger
} from "@/components/ui/drawer"
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover"

interface Props {
  moduleKey: string
  year: string
  semester: string
  /**
   * Explicitly show/hide button text. Omit for responsive (icon-only on mobile,
   * text on desktop).
   */
  showText?: boolean
  /** Extra classes applied to the trigger Button element. */
  triggerClassName?: string
  /**
   * Override the trigger Button variant. Defaults to outline/secondary based on
   * plan state.
   */
  triggerVariant?: "outline" | "ghost" | "secondary"
  /**
   * This module's own indexes, when already available (e.g. server-fetched on
   * the mod detail page). Lets the button render its enabled/disabled state
   * without waiting on the full season indexes fetch.
   */
  moduleIndexes?: Record<string, Index[]>
  /** Landing page path this button is rendered on, if any. */
  landingPage?: string
}

function PlanItems({
  timetables,
  moduleKey,
  onSelect
}: {
  timetables: Timetable[]
  moduleKey: string
  onSelect: (i: number) => void
}) {
  const { label, named } = usePlanNames()
  return (
    <>
      {timetables.map((plan, i) => {
        const inPlan = plan[moduleKey] != null
        return (
          <button
            key={i}
            onClick={() => onSelect(i)}
            className="hover:bg-accent flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors">
            <Check
              className={`size-4 transition-opacity ${inPlan ? "opacity-100" : "opacity-0"}`}
            />
            <span className="min-w-0 flex-1 truncate text-left">
              {label(i)}
            </span>
            {named(i) && (
              <span className="text-muted-foreground text-xs">
                Plan {i + 1}
              </span>
            )}
          </button>
        )
      })}
    </>
  )
}

const ModsAddToTimetableButton = ({
  moduleKey,
  year,
  semester,
  showText,
  triggerClassName,
  triggerVariant,
  moduleIndexes: moduleIndexesProp,
  landingPage
}: Props) => {
  // useTimetable() also subscribes to the timetable encoded in the URL, so on
  // /mods every button re-rendered on each search keystroke. These two fields
  // are all this button reads; select them shallowly instead.
  const { timetables, updateTimetable } = useBoundState(
    useShallow((s) => ({
      timetables: s.timetables,
      updateTimetable: s.updateTimetable
    }))
  )
  // Narrow to the primitive: settings is a new object on any settings write.
  const isMobile = useBoundState((s) => s.settings.isMobile)
  const [open, setOpen] = useState(false)
  // The season-wide index file is over 1 MB. List pages render dozens of these
  // buttons, so fetch it only once the plan picker opens (or if another part of
  // the page already did), not on mount.
  const { indexes: seasonIndexes, isLoading: seasonLoading } = useSeasonIndexes(
    year,
    semester,
    moduleIndexesProp == null && open
  )

  const moduleIndexes = moduleIndexesProp ?? seasonIndexes[moduleKey]
  const isLoading = moduleIndexesProp == null && seasonLoading
  // Until the season file has loaded, keep the button enabled: whether the
  // module has a schedule is only known after the first open.
  const seasonLoaded = Object.keys(seasonIndexes).length > 0
  const hasIndexes =
    moduleIndexesProp == null && !seasonLoaded
      ? true
      : !isLoading && moduleIndexes && Object.keys(moduleIndexes).length > 0
  const inAnyPlan = timetables.some((t) => t[moduleKey] != null)

  const handlePlanClick = (planIndex: number) => {
    if (!moduleIndexes) return
    const plan = timetables[planIndex]
    if (plan[moduleKey]) {
      const { [moduleKey]: _, ...rest } = plan
      updateTimetable(rest, planIndex)
      track("module_removed", {
        module_code: moduleKey,
        source: "mods_page"
      })
    } else {
      const bestIndex = resolveBestIndex(moduleIndexes, plan, seasonIndexes)
      updateTimetable({ ...plan, [moduleKey]: bestIndex }, planIndex)
      // The timetable page may not be opened for days, and must still be able
      // to tell what has moved since.
      if (`${year};${semester}` === CURRENT_SEMESTER_CODE)
        useBoundState.getState().acceptAddedClass(
          planIndex,
          moduleKey,
          acceptClass(
            {
              semester: CURRENT_SEMESTER_CODE,
              indexes: { [moduleKey]: moduleIndexes },
              exams: {}
            },
            moduleKey,
            bestIndex
          )
        )
      track("module_added", {
        module_code: moduleKey,
        index_key: bestIndex,
        total_modules: Object.keys(plan).length + 1,
        source: "mods_page",
        ...(landingPage ? { landing_page: landingPage } : {})
      })
    }
    // Intentionally don't close — user may want to add to multiple plans
  }

  const textEl = (() => {
    const label = inAnyPlan ? "In timetable" : "Add to timetable"
    if (showText === true) return <span>{label}</span>
    if (showText === false) return null
    return <span className="hidden sm:inline">{label}</span>
  })()

  const baseLabel = inAnyPlan ? "In timetable" : "Add to timetable"
  const buttonLabel = hasIndexes
    ? baseLabel
    : `${baseLabel} (no schedule available)`

  const trigger = (
    <Button
      variant={triggerVariant ?? (inAnyPlan ? "secondary" : "outline")}
      size="sm"
      disabled={!hasIndexes}
      aria-label={buttonLabel}
      title={buttonLabel}
      className={cn("gap-1.5", triggerClassName)}>
      {inAnyPlan ? (
        <CalendarCheck className="text-primary size-4 shrink-0" />
      ) : (
        <CalendarPlus className="size-4 shrink-0" />
      )}
      {textEl}
    </Button>
  )

  // Buttons start enabled before the season file is fetched, so the picker is
  // where a module without a schedule (or a slow fetch) has to be explained.
  const pickerNote = !hasIndexes
    ? "No schedule available"
    : moduleIndexes == null
      ? "Loading schedule…"
      : null
  const planItems = pickerNote ? (
    <p className="text-muted-foreground px-2 py-3 text-center text-sm">
      {pickerNote}
    </p>
  ) : (
    <PlanItems
      timetables={timetables}
      moduleKey={moduleKey}
      onSelect={handlePlanClick}
    />
  )

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent className="p-2 pb-6">
          <DrawerTitle className="text-muted-foreground w-full text-center text-sm font-normal">
            Select a plan
          </DrawerTitle>
          {planItems}
        </DrawerContent>
      </Drawer>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-44 p-1">
        <p className="text-muted-foreground px-2 py-1.5 text-xs font-medium">
          Select plan
        </p>
        {planItems}
      </PopoverContent>
    </Popover>
  )
}

// Memoised: list pages render one per row, and a parent re-render (a keystroke
// changing searchTerm) otherwise re-ran every button's hooks for no change.
export default memo(ModsAddToTimetableButton)

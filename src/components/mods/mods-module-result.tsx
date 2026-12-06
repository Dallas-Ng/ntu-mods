"use client"

import { memo } from "react"

import type { AllModule } from "@/types/mods"
import { cn } from "@/lib/utils"
import { controlOnCard } from "@/components/ui/card"
import ModsAddToTimetableButton from "@/components/mods/mods-add-to-timetable-button"
import ModsFavouriteButton from "@/components/mods/mods-favourite-button"
import { ModuleCardDetail, ModuleListRow } from "@/components/module-card"

interface Props {
  module: AllModule
  viewMode: "cards" | "list"
  searchTerm: string
  year: string
  semester: string
}

// Module-level constants: fresh strings on every render would be new props for
// the buttons below and defeat their own memoisation.
const TIMETABLE_TRIGGER_CLASS = cn(
  controlOnCard,
  "text-muted-foreground size-8 rounded-full p-0 motion-safe:enabled:active:scale-[0.96]"
)
const FAVOURITE_BUTTON_CLASS = cn(
  controlOnCard,
  "size-8 rounded-full motion-safe:enabled:active:scale-[0.96]"
)

/**
 * One result card or row, memoised so a keystroke or filter change only
 * re-renders the entries whose module (or search term) actually changed. The
 * buttons used to be built inline in the page render, which made their JSX new
 * props on every keystroke and no memo could help.
 */
const ModuleResult = ({
  module,
  viewMode,
  searchTerm,
  year,
  semester
}: Props) => {
  const timetableButton =
    module.isCurrentSemester === false ? undefined : (
      <ModsAddToTimetableButton
        moduleKey={module.code}
        year={year}
        semester={semester}
        showText={false}
        triggerClassName={TIMETABLE_TRIGGER_CLASS}
        triggerVariant="ghost"
      />
    )
  const favouriteButton = (
    <ModsFavouriteButton
      moduleKey={module.code}
      className={FAVOURITE_BUTTON_CLASS}
    />
  )

  return viewMode === "cards" ? (
    <ModuleCardDetail
      code={module.code}
      moduleData={module}
      searchTerm={searchTerm}
      timetableButton={timetableButton}
      favouriteButton={favouriteButton}
    />
  ) : (
    <ModuleListRow
      code={module.code}
      moduleData={module}
      searchTerm={searchTerm}
      timetableButton={timetableButton}
      favouriteButton={favouriteButton}
    />
  )
}

export default memo(ModuleResult)

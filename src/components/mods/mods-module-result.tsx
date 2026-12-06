"use client"

import { memo } from "react"

import type { AllModule } from "@/types/mods"
import { ModuleCardDetail, ModuleListRow } from "@/components/module-card"

interface Props {
  module: AllModule
  viewMode: "cards" | "list"
  searchTerm: string
  year: string
  semester: string
}

/**
 * One result card or row, memoised so a keystroke or filter change only
 * re-renders the entries whose module (or search term) actually changed. Every
 * prop is a primitive or the module object itself, so the memo holds across
 * page renders.
 */
const ModuleResult = ({
  module,
  viewMode,
  searchTerm,
  year,
  semester
}: Props) => {
  const Entry = viewMode === "cards" ? ModuleCardDetail : ModuleListRow
  return (
    <Entry
      code={module.code}
      moduleData={module}
      searchTerm={searchTerm}
      year={year}
      semester={semester}
    />
  )
}

export default memo(ModuleResult)

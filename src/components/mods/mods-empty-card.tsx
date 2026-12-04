"use client"

import type { AllModule } from "@/types/mods"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"

import { Button } from "../ui/button"

/** "AY2026/27 Semester 1", from a module's latest offering. */
function lastOfferedLabel(module: AllModule): string | undefined {
  if (!module.latestYear || !module.latestSemester) return undefined
  const nextYear = String(parseInt(module.latestYear) + 1).slice(2)
  return `AY${module.latestYear}/${nextYear} Semester ${module.latestSemester}`
}

const ModsEmptyCard = ({
  searchTerm,
  currentSemesterLabel,
  lastOffered,
  onShowAllSemesters,
  onReset
}: {
  searchTerm?: string
  /** E.g. "Semester 2", for "Not offered in Semester 2." */
  currentSemesterLabel: string
  /** First match for the same search across every semester. */
  lastOffered?: AllModule
  onShowAllSemesters: () => void
  onReset: () => void
}) => {
  const offered = lastOffered ? lastOfferedLabel(lastOffered) : undefined

  return (
    <div className={cn(cardVariants(), "w-full space-y-4 p-8 text-center")}>
      <div className="flex justify-center">
        <img
          src="/not-found.svg"
          alt=""
          width={300}
          height={200}
          className="pb-4"
        />
      </div>

      <div>
        {offered && lastOffered ? (
          <p className="text-sm">
            Not offered in {currentSemesterLabel}.{" "}
            <span className="font-medium">
              {lastOffered.code} {lastOffered.title}
            </span>{" "}
            was last offered in {offered}.
          </p>
        ) : (
          <p className="text-sm">
            {searchTerm
              ? `No modules match "${searchTerm}"`
              : "No modules match your filters"}
          </p>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {offered && (
          <Button onClick={onShowAllSemesters}>
            Show modules from all semesters
          </Button>
        )}
        <Button variant="secondary" onClick={onReset}>
          Reset filters
        </Button>
      </div>
    </div>
  )
}

export default ModsEmptyCard

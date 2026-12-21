"use client"

import { useEffect, useState } from "react"

import {
  computeBucketTargets,
  getLatestProgrammeAuCohort,
  getProgrammeAuCohort,
  getProgrammeById,
  MINOR_AU_REQUIREMENT,
  PROGRAMME_AU_CHANGE_EVENT,
  readSavedProgrammeSelection,
  saveProgrammeSelection,
  type ProgrammeAuEntry,
  type ProgrammeAuSelection
} from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { TextLink } from "@/components/ui/text-link"
import { SectionHeading } from "@/components/header"
import { fmtAu } from "./au-shared"
import { ProgrammePicker } from "./programme-picker"

export default function BdeQuotaLookup() {
  const latestCohort = getLatestProgrammeAuCohort()
  const [selection, setSelection] = useState<ProgrammeAuSelection | null>(null)

  useEffect(() => {
    const sync = () => {
      const saved = readSavedProgrammeSelection()
      if (!saved) {
        setSelection(null)
        return
      }
      const entry = getProgrammeById(saved.id, saved.cohort)
      setSelection(entry ? saved : null)
    }

    sync()
    window.addEventListener(PROGRAMME_AU_CHANGE_EVENT, sync)
    return () => window.removeEventListener(PROGRAMME_AU_CHANGE_EVENT, sync)
  }, [])

  const activeCohort = selection?.cohort ?? latestCohort.cohort
  const selectedEntry: ProgrammeAuEntry | undefined = selection
    ? getProgrammeById(selection.id, activeCohort)
    : undefined

  const choose = (id: string) => {
    const saved = readSavedProgrammeSelection()
    const next: ProgrammeAuSelection = {
      cohort: activeCohort,
      id,
      ...(saved?.noPhysics ? { noPhysics: true } : {})
    }
    setSelection(next)
    saveProgrammeSelection(next)
  }

  const clear = () => {
    setSelection(null)
    saveProgrammeSelection(null)
  }

  const targets = selectedEntry
    ? computeBucketTargets(selectedEntry, {
        noPhysics: selection?.noPhysics === true
      })
    : null

  return (
    <section
      className={cn(cardVariants(), "space-y-4 p-4 sm:p-5")}
      aria-labelledby="bde-quota-lookup-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-0.5">
          <SectionHeading as="h3" id="bde-quota-lookup-heading">
            Check your BDE quota
          </SectionHeading>
          <p className="text-muted-foreground text-sm">
            Select your programme to see required BDE AUs and whether a 15 AU
            minor fits.
          </p>
        </div>
        <span className="text-muted-foreground text-xs">
          {getProgrammeAuCohort(activeCohort).label} intake
        </span>
      </div>

      <ProgrammePicker
        cohort={activeCohort}
        value={selectedEntry?.id ?? ""}
        onChange={choose}
        onClear={clear}
        placeholder="Select your programme"
        formatMeta={(entry) =>
          `${fmtAu(computeBucketTargets(entry).bde)} BDE AU`
        }
        className="max-w-lg"
      />

      {selectedEntry && targets && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="bg-background space-y-1 rounded-lg p-3">
            <p className="text-muted-foreground text-xs">Required BDE AUs</p>
            <p className="text-base font-semibold tabular-nums">
              {fmtAu(targets.bde)} AU
            </p>
            <p className="text-muted-foreground text-xs">
              {targets.bde >= MINOR_AU_REQUIREMENT
                ? "Fits a 15 AU minor within BDEs."
                : "A 15 AU minor exceeds your BDE budget."}
            </p>
          </div>
          <div className="bg-background space-y-1 rounded-lg p-3">
            <p className="text-muted-foreground text-xs">Total degree AUs</p>
            <p className="text-base font-semibold tabular-nums">
              {fmtAu(targets.total)} AU
            </p>
            <p className="text-muted-foreground text-xs">
              {selectedEntry.durationYears}-year programme
            </p>
          </div>
        </div>
      )}

      <div className="flex justify-end">
        <TextLink
          href="/tools/au-requirements"
          variant="muted"
          arrow
          className="text-xs">
          Full programme AU breakdown
        </TextLink>
      </div>
    </section>
  )
}

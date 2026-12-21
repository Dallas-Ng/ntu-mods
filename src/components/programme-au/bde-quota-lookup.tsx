"use client"

import { useEffect, useState } from "react"

import {
  computeBucketTargets,
  formatProgrammeDisplayName,
  getLatestProgrammeAuCohort,
  getProgrammeAuCohort,
  getProgrammeById,
  MINOR_AU_REQUIREMENT,
  PROGRAMME_AU_CHANGE_EVENT,
  readSavedProgrammeSelection,
  saveProgrammeSelection,
  searchProgrammes,
  type ProgrammeAuEntry,
  type ProgrammeAuSelection
} from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { TextLink } from "@/components/ui/text-link"
import { SectionHeading } from "@/components/header"

const MAX_RESULTS = 8

export default function BdeQuotaLookup() {
  const latestCohort = getLatestProgrammeAuCohort()
  const cohortFile = getProgrammeAuCohort(latestCohort.cohort)
  const [selection, setSelection] = useState<ProgrammeAuSelection | null>(null)
  const [query, setQuery] = useState("")

  useEffect(() => {
    const sync = () => {
      const saved = readSavedProgrammeSelection()
      if (!saved) {
        setSelection(null)
        return
      }
      const entry = getProgrammeById(saved.id, saved.cohort)
      if (!entry) return
      setSelection(saved)
      setQuery(formatProgrammeDisplayName(entry))
    }

    sync()
    window.addEventListener(PROGRAMME_AU_CHANGE_EVENT, sync)
    return () => window.removeEventListener(PROGRAMME_AU_CHANGE_EVENT, sync)
  }, [])

  const selectedEntry: ProgrammeAuEntry | undefined = selection
    ? getProgrammeById(selection.id, selection.cohort)
    : undefined
  const selectedName = selectedEntry
    ? formatProgrammeDisplayName(selectedEntry)
    : ""

  const trimmedQuery = query.trim()
  const results =
    trimmedQuery && trimmedQuery !== selectedName
      ? searchProgrammes(cohortFile.programmes, trimmedQuery).slice(
          0,
          MAX_RESULTS
        )
      : []

  const showResults = trimmedQuery.length > 0 && trimmedQuery !== selectedName

  const choose = (entry: ProgrammeAuEntry) => {
    const saved = readSavedProgrammeSelection()
    const next: ProgrammeAuSelection = {
      cohort: latestCohort.cohort,
      id: entry.id,
      ...(saved?.noPhysics ? { noPhysics: true } : {})
    }
    setSelection(next)
    setQuery(formatProgrammeDisplayName(entry))
    saveProgrammeSelection(next)
  }

  const targets = selectedEntry
    ? computeBucketTargets(selectedEntry, {
        noPhysics: selection?.noPhysics === true
      })
    : null

  return (
    <section
      className={cn(cardVariants(), "space-y-3 p-4")}
      aria-labelledby="bde-quota-lookup-heading">
      <div className="space-y-1">
        <SectionHeading as="h3" id="bde-quota-lookup-heading">
          Check your BDE quota
        </SectionHeading>
        <p className="text-muted-foreground text-xs">
          Pick your programme to see its required BDEs and whether a 15 AU minor
          fits.
        </p>
      </div>

      <div className="relative max-w-md space-y-1.5">
        <label
          htmlFor="bde-quota-lookup-programme"
          className="text-sm font-medium">
          Programme
        </label>
        <Input
          id="bde-quota-lookup-programme"
          type="search"
          autoComplete="off"
          placeholder="Search your programme"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="bg-background"
          role="combobox"
          aria-expanded={showResults && results.length > 0}
          aria-controls="bde-quota-lookup-results"
          aria-autocomplete="list"
        />
        {showResults && (
          <div
            id="bde-quota-lookup-results"
            role="listbox"
            aria-label="Matching programmes"
            className="bg-popover border-border absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-md border p-1 shadow-md">
            {results.length > 0 ? (
              results.map((entry) => (
                <div key={entry.id} role="option" aria-selected={false}>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => choose(entry)}
                    className="h-auto w-full flex-col items-start gap-0.5 px-3 py-2 text-left whitespace-normal">
                    <span className="text-sm font-medium">
                      {formatProgrammeDisplayName(entry)}
                    </span>
                    <span className="text-muted-foreground text-xs font-normal">
                      {entry.categoryLabel}
                    </span>
                  </Button>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground px-3 py-2 text-xs">
                No matching programmes.
              </p>
            )}
          </div>
        )}
      </div>

      {selectedEntry && targets && (
        <div className="space-y-2">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground text-xs">Required BDE AUs</p>
              <p className="text-sm font-semibold tabular-nums">
                {targets.bde} AU of BDEs
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Total AUs</p>
              <p className="text-sm font-semibold tabular-nums">
                {targets.total} AU
              </p>
            </div>
          </div>
          <p className="text-muted-foreground text-xs">
            {targets.bde >= MINOR_AU_REQUIREMENT
              ? "A 15 AU minor fits within your BDE budget."
              : "A 15 AU minor does not fit within your BDE budget."}
          </p>
        </div>
      )}

      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>{getProgrammeAuCohort(selection?.cohort).label} intake</span>
        <TextLink href="/tools/au-requirements" variant="muted" arrow>
          Programme AU requirements
        </TextLink>
      </div>
    </section>
  )
}

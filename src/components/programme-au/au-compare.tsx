"use client"

import { useEffect, useMemo, useState } from "react"

import { Info } from "lucide-react"

import {
  CATEGORY_SHORT_LABELS,
  computeBucketTargets,
  getLatestProgrammeAuCohort,
  getProgrammeAuCohort,
  resolveAu
} from "@/lib/programme-au"
import type { ProgrammeAuEntry } from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { ExternalLinkIcon, TextLink } from "@/components/ui/text-link"
import { ProgrammePicker } from "./programme-picker"
import { fmtAu, minorFitShort } from "./au-shared"

const PRESETS: { id: string; label: string; ids: string[] }[] = [
  {
    id: "cs",
    label: "CS vs DSAI vs CEG",
    ids: [
      "single-major/computer-science-pi",
      "single-major/data-science-and-artificial-intelligence",
      "single-major/computer-engineering-pi"
    ]
  },
  {
    id: "business",
    label: "3-Year vs 4-Year Business",
    ids: [
      "single-major/3-year-business-finance",
      "single-major/4-year-business-finance"
    ]
  }
]

type Slots = [string, string, string]

const emptySlots: Slots = ["", "", ""]

const formatDate = (iso: string) => {
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(date)
}

function presetSlots(programmes: ProgrammeAuEntry[], ids: string[]): Slots {
  const existing = ids.filter((id) =>
    programmes.some((entry) => entry.id === id)
  )
  return [existing[0] ?? "", existing[1] ?? "", existing[2] ?? ""]
}

function CompareRow({
  label,
  values
}: {
  label: string
  values: React.ReactNode[]
}) {
  return (
    <tr>
      <td className="font-medium">{label}</td>
      {values.map((value, index) => (
        <td key={index} className="text-right tabular-nums">
          {value}
        </td>
      ))}
    </tr>
  )
}

export default function AuCompare({
  cohort = getLatestProgrammeAuCohort().cohort
}: { cohort?: string } = {}) {
  const cohortFile = useMemo(() => getProgrammeAuCohort(cohort), [cohort])
  const programmes = cohortFile.programmes
  const [slots, setSlots] = useState<Slots>(() =>
    presetSlots(programmes, PRESETS[0].ids)
  )

  useEffect(() => {
    setSlots(presetSlots(programmes, PRESETS[0].ids))
  }, [programmes])

  const entries = slots
    .map((id) => programmes.find((entry) => entry.id === id))
    .filter((entry): entry is ProgrammeAuEntry => Boolean(entry))

  const setSlot = (index: number, id: string) => {
    setSlots((previous) => {
      const next = [...previous] as Slots
      if (id) {
        for (let i = 0; i < next.length; i++) {
          if (i !== index && next[i] === id) next[i] = ""
        }
      }
      next[index] = id
      return next
    })
  }

  const applyPreset = (presetId: string) => {
    const preset = PRESETS.find((item) => item.id === presetId)
    if (!preset) return
    setSlots(presetSlots(programmes, preset.ids))
  }

  const summaries = entries.map((entry) => ({
    entry,
    targets: computeBucketTargets(entry)
  }))
  const maxYears = Math.max(0, ...entries.map((entry) => entry.durationYears))

  return (
    <div className="space-y-5">
      <Alert variant="warning" role="note">
        <Info />
        <AlertDescription>
          <p>
            Based on the latest {cohortFile.label} Year 1 intake. If you
            matriculated in an earlier batch, check your{" "}
            <TextLink href="/tools/degree-audit">Degree Audit</TextLink>.
          </p>
        </AlertDescription>
      </Alert>

      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span>Updated {formatDate(cohortFile.updatedOn)}</span>
        <TextLink
          href={cohortFile.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs">
          Official NTU PDF
          <ExternalLinkIcon className="size-3 text-current" />
        </TextLink>
      </div>

      <div className="space-y-2">
        <p className="text-muted-foreground text-xs font-medium">
          Quick presets
        </p>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <Button
              key={preset.id}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => applyPreset(preset.id)}>
              {preset.label}
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSlots(emptySlots)}>
            Clear all
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {slots.map((value, index) => (
          <ProgrammePicker
            key={index}
            cohort={cohort}
            value={value}
            onChange={(id) => setSlot(index, id)}
            onClear={() => setSlot(index, "")}
            label={`Programme ${index + 1}`}
            placeholder="Pick a programme"
          />
        ))}
      </div>

      {entries.length > 0 ? (
        <div className="space-y-2">
          <div className="overflow-x-auto">
            <table
              className={cn(
                "data-table w-full table-fixed border text-sm tabular-nums",
                entries.length === 1 && "min-w-[22rem]",
                entries.length === 2 && "min-w-[32rem]",
                entries.length >= 3 && "min-w-[42rem]"
              )}>
              <caption className="sr-only">Programme AU comparison</caption>
              <colgroup>
                <col className="w-40" />
                {entries.map((entry) => (
                  <col key={entry.id} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th>Requirement</th>
                  {entries.map((entry) => (
                    <th key={entry.id} className="align-top">
                      <span className="block">{entry.name}</span>
                      {entry.group && (
                        <span className="text-muted-foreground mt-0.5 block text-xs font-normal">
                          {entry.group}
                        </span>
                      )}
                      <span className="text-muted-foreground mt-0.5 block text-xs font-normal">
                        {CATEGORY_SHORT_LABELS[entry.category]}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <CompareRow
                  label="Duration"
                  values={entries.map(
                    (entry) => `${entry.durationYears} years`
                  )}
                />
                <CompareRow
                  label="Total AUs"
                  values={summaries.map(({ targets }) => fmtAu(targets.total))}
                />
                <CompareRow
                  label="Core"
                  values={summaries.map(({ targets }) => fmtAu(targets.core))}
                />
                <CompareRow
                  label="Major PE"
                  values={summaries.map(({ targets }) =>
                    fmtAu(targets.majorPe)
                  )}
                />
                <CompareRow
                  label="ICC"
                  values={summaries.map(({ targets }) => fmtAu(targets.icc))}
                />
                <CompareRow
                  label="BDE"
                  values={summaries.map(({ targets }) => fmtAu(targets.bde))}
                />
                <CompareRow
                  label="Scholar AUs"
                  values={summaries.map(({ targets }) =>
                    fmtAu(targets.scholar)
                  )}
                />
                <CompareRow
                  label="15-AU minor fit"
                  values={summaries.map(({ targets }) =>
                    minorFitShort(targets.bde)
                  )}
                />
                <CompareRow
                  label="Overlap [ ] AUs"
                  values={summaries.map(({ targets }) =>
                    targets.overlap > 0 ? fmtAu(targets.overlap) : "-"
                  )}
                />
                {Array.from({ length: maxYears }, (_, index) => index + 1).map(
                  (year) => (
                    <CompareRow
                      key={year}
                      label={`Year ${year} load`}
                      values={entries.map((entry) => {
                        const yearData = entry.years.find(
                          (item) => item.year === year
                        )
                        if (!yearData) return "-"
                        const au = resolveAu(yearData.total)
                        return au > 0 ? `${fmtAu(au)} AU` : "-"
                      })}
                    />
                  )
                )}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Figures use the standard AU column from the official NTU PDF. Open a
            programme on Programme AU Requirements to switch to the no-physics
            column for programmes that offer it.
          </p>
        </div>
      ) : (
        <div
          className={cn(cardVariants(), "text-muted-foreground p-6 text-sm")}>
          Pick up to three programmes to compare their AU requirements side by
          side.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <TextLink href="/tools/au-requirements">
          Programme AU Requirements
        </TextLink>
        <TextLink href="/tools/degree-audit">
          Check Degree Audit progress
        </TextLink>
      </div>
    </div>
  )
}

"use client"

import { useEffect, useMemo, useState } from "react"

import { Info } from "lucide-react"

import {
  CATEGORY_SHORT_LABELS,
  computeBucketTargets,
  getProgrammeAuCohort,
  getProgrammeAuCohorts,
  getProgrammeById,
  readSavedProgrammeSelection,
  resolveAu,
  saveProgrammeSelection
} from "@/lib/programme-au"
import type {
  AuValue,
  ProgrammeAuEntry,
  ProgrammeCategory
} from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { SectionHeading } from "@/components/header"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ExternalLinkIcon, TextLink } from "@/components/ui/text-link"
import {
  applicableYearColumns,
  bucketSubLabels,
  fmtAu,
  minorFitLabel,
  SegmentedAuBar,
  YEAR_COLUMNS
} from "./au-shared"
import { ProgrammePicker } from "./programme-picker"

const CATEGORY_OPTIONS: { value: ProgrammeCategory | "all"; label: string }[] =
  [
    { value: "all", label: "All categories" },
    { value: "single-major", label: "Single Major" },
    { value: "second-major", label: "Second Major" },
    { value: "double-major", label: "Double Major" },
    { value: "double-degree", label: "Double Degree" },
    { value: "cn-yang", label: "CN Yang" },
    { value: "usp", label: "USP" },
    { value: "taisp", label: "TAISP" },
    { value: "ngl", label: "NGL" },
    { value: "integrated", label: "Integrated" }
  ]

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

function ProgrammeDetail({
  entry,
  cohort,
  cohortLabel,
  noPhysics,
  onNoPhysicsChange
}: {
  entry: ProgrammeAuEntry
  cohort: string
  cohortLabel: string
  noPhysics: boolean
  onNoPhysicsChange: (value: boolean) => void
}) {
  const opts = { noPhysics }
  const targets = computeBucketTargets(entry, opts)
  const buckets = entry.totals
  const columns = applicableYearColumns(entry)
  const typicalPerSem =
    entry.durationYears > 0 && targets.total > 0
      ? Math.round(targets.total / (entry.durationYears * 2))
      : 0

  const iccDetail = bucketSubLabels([
    { label: "Common", value: resolveAu(buckets.iccCommonCore, opts) },
    {
      label: "Prof",
      value: resolveAu(buckets.iccProfessional, opts)
    },
    {
      label: "Care",
      value: resolveAu(buckets.iccCareServeLearn, opts)
    }
  ])

  const scholarDetail = bucketSubLabels([
    { label: "USP core", value: resolveAu(buckets.uspCore, opts) },
    { label: "USP PE", value: resolveAu(buckets.uspPe, opts) },
    { label: "TAISP core", value: resolveAu(buckets.taispCore, opts) },
    { label: "TAISP MPE", value: resolveAu(buckets.taispMpe, opts) },
    { label: "NGL core", value: resolveAu(buckets.nglCore, opts) }
  ])

  const cards: { label: string; value: number; detail: string }[] = [
    {
      label: "Major",
      value: targets.core + targets.majorPe,
      detail: `Core ${fmtAu(targets.core)} · Major PE ${fmtAu(targets.majorPe)}`
    },
    {
      label: "ICC",
      value: targets.icc,
      detail: iccDetail || "Interdisciplinary core"
    },
    {
      label: "BDE",
      value: targets.bde,
      detail: minorFitLabel(targets.bde)
    }
  ]
  if (targets.scholar > 0) {
    cards.push({
      label: "Scholar",
      value: targets.scholar,
      detail: scholarDetail || "USP, TAISP or NGL requirements"
    })
  }

  const notes: string[] = []
  if (entry.flags.hasPi || entry.flags.hasPa) {
    notes.push(
      "PI is Professional Internship and PA is Professional Attachment. Check your school's website for other attachment options."
    )
  }
  if (entry.flags.hasPhysicsOption) {
    notes.push(
      "Students without A-Level Physics take PH1012 Physics A (4 AUs), which adds 1 AU to Core and total AUs."
    )
  }
  if (entry.flags.hasOverlap || targets.overlap > 0) {
    notes.push(
      "Numbers in [ ] are AUs that can double-count towards both your major and second major, assuming maximum overlapping courses."
    )
  }

  const cell = (value: AuValue | undefined, key: string, bold = false) => {
    const au = resolveAu(value, opts)
    const overlap = value?.overlapAu ?? 0
    return (
      <td
        key={key}
        className={cn(
          "tabular-nums",
          au === 0 && "text-muted-foreground",
          bold && "font-semibold"
        )}>
        {au > 0 ? fmtAu(au) : "-"}
        {overlap > 0 && (
          <span className="bg-muted text-muted-foreground ml-1 inline-block rounded px-1 text-xs font-normal tabular-nums">
            [{fmtAu(overlap)}]
          </span>
        )}
      </td>
    )
  }

  return (
    <section className="space-y-6" aria-label={`${entry.name} AU requirements`}>
      <div className={cn(cardVariants(), "space-y-5 p-5")}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <SectionHeading as="h3">{entry.name}</SectionHeading>
            {entry.group && (
              <p className="text-muted-foreground text-sm">{entry.group}</p>
            )}
            <p className="text-muted-foreground text-xs">
              {CATEGORY_SHORT_LABELS[entry.category]} · {entry.durationYears}{" "}
              years
              {typicalPerSem > 0 ? ` · ~${typicalPerSem} AU/sem` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {entry.flags.hasPhysicsOption && (
              <label className="bg-background flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium">
                <Switch
                  id="au-no-physics"
                  checked={noPhysics}
                  onCheckedChange={onNoPhysicsChange}
                />
                <span>No A-Level Physics (PH1012)</span>
              </label>
            )}
            <div className="text-right">
              <p className="text-3xl leading-none font-bold tracking-tight tabular-nums">
                {fmtAu(targets.total)}
              </p>
              <p className="text-muted-foreground mt-1 text-xs">AU total</p>
            </div>
          </div>
        </div>

        <SegmentedAuBar summary={targets} />

        <div
          className={cn(
            "grid gap-3 sm:grid-cols-3",
            cards.length === 4 && "lg:grid-cols-4"
          )}>
          {cards.map((card) => (
            <div
              key={card.label}
              className="bg-background space-y-1 rounded-lg p-3.5">
              <p className="text-muted-foreground text-xs">{card.label}</p>
              <p className="text-xl font-bold tracking-tight tabular-nums">
                {fmtAu(card.value)}{" "}
                <span className="text-muted-foreground text-xs font-normal">
                  AU
                </span>
              </p>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {card.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <SectionHeading as="h3">Year-by-year breakdown</SectionHeading>
        <div className="overflow-x-auto">
          <table className="data-table w-full min-w-[40rem] table-fixed border text-sm tabular-nums">
            <colgroup>
              <col className="w-24" />
              {columns.map((key) => (
                <col key={key} />
              ))}
              <col />
            </colgroup>
            <thead>
              <tr>
                <th>Year</th>
                {columns.map((key) => {
                  const column = YEAR_COLUMNS.find((c) => c.key === key)
                  return <th key={key}>{column?.label}</th>
                })}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {entry.years.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length + 2}
                    className="text-muted-foreground text-center">
                    This programme is marked TBC on the official PDF.
                  </td>
                </tr>
              ) : (
                entry.years.map((year) => (
                  <tr key={year.year}>
                    <td className="font-medium">Year {year.year}</td>
                    {columns.map((key) => cell(year[key], key))}
                    {cell(year.total, "total", true)}
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-semibold">Total</td>
                {columns.map((key) => cell(buckets[key], key, true))}
                <td className="font-semibold tabular-nums">
                  {fmtAu(targets.total)}
                  {(buckets.total.overlapAu ?? 0) > 0 && (
                    <span className="bg-muted text-muted-foreground ml-1 inline-block rounded px-1 text-xs font-normal tabular-nums">
                      [{fmtAu(buckets.total.overlapAu ?? 0)}]
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="text-muted-foreground space-y-1 text-xs leading-relaxed">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <p>
            Source: NTU Programme AU requirements ({cohortLabel} intake, page{" "}
            {entry.page}).
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <a
          href="/tools/degree-audit"
          className={buttonVariants({ size: "sm" })}>
          Check Degree Audit progress
        </a>
        <a
          href="/tools/compare-programmes"
          className={buttonVariants({ variant: "outline", size: "sm" })}>
          Compare programmes
        </a>
        <a
          href={`/tools/cgpa-planner?programme=${encodeURIComponent(entry.id)}&cohort=${encodeURIComponent(cohort)}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}>
          Open in CGPA Planner
        </a>
        <a
          href="/bde"
          className={buttonVariants({ variant: "outline", size: "sm" })}>
          Browse BDE modules
        </a>
      </div>
    </section>
  )
}

export default function ProgrammeAuExplorer() {
  const cohorts = useMemo(() => getProgrammeAuCohorts(), [])
  const latest = cohorts[0]
  const [cohort, setCohort] = useState(latest?.cohort ?? "")
  const [selectedId, setSelectedId] = useState("")
  const [noPhysics, setNoPhysics] = useState(false)
  const [category, setCategory] = useState<ProgrammeCategory | "all">("all")

  useEffect(() => {
    const saved = readSavedProgrammeSelection()
    if (!saved) return
    const meta = cohorts.find((item) => item.cohort === saved.cohort)
    if (!meta) return
    const entry = getProgrammeById(saved.id, saved.cohort)
    if (!entry) return
    setCohort(saved.cohort)
    setSelectedId(entry.id)
    setNoPhysics(Boolean(saved.noPhysics && entry.flags.hasPhysicsOption))
  }, [cohorts])

  const cohortFile = useMemo(() => getProgrammeAuCohort(cohort), [cohort])
  const programmes = cohortFile.programmes
  const selected = selectedId
    ? programmes.find((entry) => entry.id === selectedId)
    : undefined

  const selectProgramme = (id: string) => {
    const entry = programmes.find((item) => item.id === id)
    setSelectedId(id)
    setNoPhysics(false)
    if (entry) saveProgrammeSelection({ cohort, id })
  }

  const clearProgramme = () => {
    setSelectedId("")
    setNoPhysics(false)
    saveProgrammeSelection(null)
  }

  const changeNoPhysics = (next: boolean) => {
    setNoPhysics(next)
    if (selected) {
      saveProgrammeSelection({
        cohort,
        id: selected.id,
        ...(next ? { noPhysics: true } : {})
      })
    }
  }

  const changeCohort = (next: string) => {
    setCohort(next)
    const entry = selectedId ? getProgrammeById(selectedId, next) : undefined
    if (entry) {
      const nextPhysics = noPhysics && Boolean(entry.flags.hasPhysicsOption)
      setNoPhysics(nextPhysics)
      saveProgrammeSelection({
        cohort: next,
        id: entry.id,
        ...(nextPhysics ? { noPhysics: true } : {})
      })
    } else {
      setSelectedId("")
      setNoPhysics(false)
      saveProgrammeSelection(null)
    }
  }

  return (
    <div className="space-y-4">
      <Alert variant="warning" role="note">
        <Info />
        <AlertDescription>
          <p>
            Based on the latest {cohortFile.label} Year 1 intake. If you
            matriculated in an earlier batch, check your{" "}
            <TextLink href="/tools/degree-audit">Degree Audit</TextLink> or read
            the{" "}
            <TextLink href="/articles/ntu-degree-audit-guide">
              Degree Audit guide
            </TextLink>
            .
            {cohorts.length > 1 &&
              " You can switch cohort below if you matriculated in another year."}
          </p>
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {cohorts.length > 1 ? (
          <Select
            value={cohort}
            onValueChange={(value) => {
              if (value) changeCohort(value)
            }}>
            <SelectTrigger
              aria-label="Intake cohort"
              className="bg-background w-36">
              <SelectValue placeholder="Select cohort" />
            </SelectTrigger>
            <SelectContent>
              {cohorts.map((item) => (
                <SelectItem key={item.cohort} value={item.cohort}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span />
        )}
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
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <ProgrammePicker
          cohort={cohort}
          value={selectedId}
          onChange={selectProgramme}
          onClear={clearProgramme}
          categoryFilter={category}
          placeholder="Search and select your programme..."
          className="min-w-0 flex-1"
        />
        <Select
          value={category}
          onValueChange={(value) => {
            if (value) setCategory(value as ProgrammeCategory | "all")
          }}>
          <SelectTrigger
            aria-label="Category"
            className="bg-background w-full sm:w-48">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            {CATEGORY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selected ? (
        <ProgrammeDetail
          entry={selected}
          cohort={cohort}
          cohortLabel={cohortFile.label}
          noPhysics={noPhysics}
          onNoPhysicsChange={changeNoPhysics}
        />
      ) : (
        <div
          className={cn(cardVariants(), "text-muted-foreground p-6 text-sm")}>
          Select a programme to see its AU breakdown.
        </div>
      )}
    </div>
  )
}

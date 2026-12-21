"use client"

import { useEffect, useMemo, useState } from "react"

import {
  CATEGORY_SHORT_LABELS,
  computeBucketTargets,
  getProgrammeAuCohort,
  getProgrammeAuCohorts,
  getProgrammeById,
  readSavedProgrammeSelection,
  resolveAu,
  saveProgrammeSelection,
  searchProgrammes
} from "@/lib/programme-au"
import type {
  AuValue,
  ProgrammeAuEntry,
  ProgrammeCategory,
  ProgrammeAuSearchFilters
} from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { SectionHeading } from "@/components/header"
import { buttonVariants } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { SearchField } from "@/components/ui/search-field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ExternalLinkIcon, TextLink } from "@/components/ui/text-link"
import { AuCompare } from "./au-compare"
import { AuProgress } from "./au-progress"
import {
  applicableYearColumns,
  bucketSubLabels,
  fmtAu,
  minorFitLabel,
  SegmentedAuBar,
  YEAR_COLUMNS
} from "./au-shared"

const CATEGORY_OPTIONS: { value: ProgrammeCategory | "all"; label: string }[] =
  [
    { value: "all", label: "All" },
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

const TRACK_OPTIONS: {
  value: NonNullable<ProgrammeAuSearchFilters["track"]>
  label: string
}[] = [
  { value: "all", label: "All" },
  { value: "pi", label: "PI" },
  { value: "pa", label: "PA" },
  { value: "wsdeg", label: "WSDeg" },
  { value: "accelerated", label: "Accelerated" }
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

function FilterChip({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "focus-visible:ring-ring/50 rounded-full px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-[3px]",
        active
          ? "bg-primary-subtle text-foreground font-medium"
          : "bg-muted text-foreground hover:bg-accent"
      )}>
      {children}
    </button>
  )
}

function ProgrammeDetail({
  entry,
  cohort,
  cohortLabel,
  footnotes,
  noPhysics,
  onNoPhysicsChange
}: {
  entry: ProgrammeAuEntry
  cohort: string
  cohortLabel: string
  footnotes: string[]
  noPhysics: boolean
  onNoPhysicsChange: (value: boolean) => void
}) {
  const opts = { noPhysics }
  const targets = computeBucketTargets(entry, opts)
  const buckets = entry.totals
  const columns = applicableYearColumns(entry)

  const iccDetail = bucketSubLabels([
    { label: "Common core", value: resolveAu(buckets.iccCommonCore, opts) },
    {
      label: "Professional",
      value: resolveAu(buckets.iccProfessional, opts)
    },
    {
      label: "Care/Serve/Learn",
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
      label: "Total AUs",
      value: targets.total,
      detail: `${entry.durationYears}-year programme`
    },
    {
      label: "Major (Core + MPE)",
      value: targets.core + targets.majorPe,
      detail: `Core ${fmtAu(targets.core)} AU + Major PE ${fmtAu(targets.majorPe)} AU`
    },
    {
      label: "ICC",
      value: targets.icc,
      detail: iccDetail || "Interdisciplinary collaborative courses"
    },
    {
      label: "BDE",
      value: targets.bde,
      detail: minorFitLabel(targets.bde)
    }
  ]
  if (targets.scholar > 0) {
    cards.push({
      label: "Scholar AUs",
      value: targets.scholar,
      detail: scholarDetail || "USP, TAISP or NGL requirements"
    })
  }

  const cell = (value: AuValue | undefined, key: string) => {
    const au = resolveAu(value, opts)
    const overlap = value?.overlapAu ?? 0
    return (
      <td key={key} className="text-right tabular-nums">
        {au > 0 ? fmtAu(au) : "-"}
        {overlap > 0 && (
          <span className="bg-muted text-muted-foreground ml-1 inline-block rounded px-1 text-xs tabular-nums">
            [{fmtAu(overlap)}]
          </span>
        )}
      </td>
    )
  }

  return (
    <section className="space-y-5" aria-label={`${entry.name} AU requirements`}>
      <div className="space-y-2">
        <SectionHeading as="h3">{entry.name}</SectionHeading>
        <div className="space-y-1">
          {entry.group && (
            <p className="text-muted-foreground text-sm">{entry.group}</p>
          )}
          <p className="text-muted-foreground text-xs">
            {CATEGORY_SHORT_LABELS[entry.category]} · {entry.durationYears}{" "}
            years · Page {entry.page} of the official PDF
          </p>
        </div>
      </div>

      {entry.flags.hasPhysicsOption && (
        <div
          className={cn(
            cardVariants(),
            "flex items-center justify-between gap-4 p-4"
          )}>
          <div className="space-y-0.5">
            <label
              htmlFor="au-no-physics"
              className="text-sm leading-none font-medium">
              No A-Level Physics (PH1012)
            </label>
            <p className="text-muted-foreground text-xs">
              Uses the official no-physics column, including PH1012.
            </p>
          </div>
          <Switch
            id="au-no-physics"
            checked={noPhysics}
            onCheckedChange={onNoPhysicsChange}
          />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map((card) => (
          <div key={card.label} className={cn(cardVariants(), "space-y-1 p-4")}>
            <p className="text-muted-foreground text-xs font-medium">
              {card.label}
            </p>
            <p className="text-base font-semibold tabular-nums">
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

      <div className={cn(cardVariants(), "space-y-3 p-4")}>
        <p className="text-sm font-medium">AU breakdown</p>
        <SegmentedAuBar summary={targets} />
      </div>

      <div className="space-y-2">
        <SectionHeading as="h3">Year-by-year breakdown</SectionHeading>
        <div className="overflow-x-auto">
          <table className="data-table w-full min-w-[40rem] border text-sm tabular-nums">
            <thead>
              <tr>
                <th>Year</th>
                {columns.map((key) => {
                  const column = YEAR_COLUMNS.find((c) => c.key === key)
                  return (
                    <th key={key} className="text-right">
                      {column?.label}
                    </th>
                  )
                })}
                <th className="text-right">Total</th>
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
                    {cell(year.total, "total")}
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr>
                <td className="font-medium">Total</td>
                {columns.map((key) => cell(buckets[key], key))}
                <td className="text-right font-medium tabular-nums">
                  {fmtAu(targets.total)}
                  {(buckets.total.overlapAu ?? 0) > 0 && (
                    <span className="bg-muted text-muted-foreground ml-1 inline-block rounded px-1 text-xs tabular-nums">
                      [{fmtAu(buckets.total.overlapAu ?? 0)}]
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div
        className={cn(
          cardVariants(),
          "text-muted-foreground space-y-2 p-4 text-xs leading-relaxed"
        )}>
        <p className="text-foreground text-sm font-medium">
          How to read this table
        </p>
        <ul className="list-disc space-y-1 pl-4">
          {footnotes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <p>
          Requirements are from the official NTU Programme AU requirements for
          the {cohortLabel} intake cohort.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <a
          href={`/tools/cgpa-planner?programme=${encodeURIComponent(entry.id)}&cohort=${encodeURIComponent(cohort)}`}
          className={buttonVariants({ size: "sm" })}>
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
  const [tab, setTab] = useState("explore")

  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<ProgrammeCategory | "all">("all")
  const [track, setTrack] =
    useState<NonNullable<ProgrammeAuSearchFilters["track"]>>("all")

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

  const cohortMeta = cohorts.find((item) => item.cohort === cohort) ?? latest
  const cohortFile = useMemo(() => getProgrammeAuCohort(cohort), [cohort])
  const programmes = cohortFile.programmes
  const selected = selectedId
    ? programmes.find((entry) => entry.id === selectedId)
    : undefined

  const matches = useMemo(
    () => searchProgrammes(programmes, query, { category, track }),
    [programmes, query, category, track]
  )
  const shown = matches.slice(0, 100)

  const selectProgramme = (id: string) => {
    const entry = programmes.find((item) => item.id === id)
    setSelectedId(id)
    setNoPhysics(false)
    if (entry) saveProgrammeSelection({ cohort, id })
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <label
            htmlFor="au-cohort"
            className="text-muted-foreground text-xs font-medium">
            Intake cohort
          </label>
          <Select
            value={cohort}
            onValueChange={(value) => {
              if (value) changeCohort(value)
            }}>
            <SelectTrigger id="au-cohort" className="bg-background w-44">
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
        </div>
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

      <Tabs value={tab} onValueChange={setTab} className="space-y-5">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="explore" className="flex-1">
            Explore
          </TabsTrigger>
          <TabsTrigger value="compare" className="flex-1">
            Compare
          </TabsTrigger>
          <TabsTrigger value="progress" className="flex-1">
            Check progress
          </TabsTrigger>
        </TabsList>

        <TabsContent value="explore" className="space-y-4">
          <div className="space-y-3">
            <SearchField
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search programmes, groups or categories..."
              aria-label="Search programmes"
            />

            <div className="space-y-2">
              <p className="text-muted-foreground text-xs font-medium">
                Category
              </p>
              <div className="flex flex-wrap gap-2">
                {CATEGORY_OPTIONS.map((option) => (
                  <FilterChip
                    key={option.value}
                    active={category === option.value}
                    onClick={() => setCategory(option.value)}>
                    {option.label}
                  </FilterChip>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-muted-foreground text-xs font-medium">Track</p>
              <div className="flex flex-wrap gap-2">
                {TRACK_OPTIONS.map((option) => (
                  <FilterChip
                    key={option.value}
                    active={track === option.value}
                    onClick={() => setTrack(option.value)}>
                    {option.label}
                  </FilterChip>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs">
                Showing {shown.length} of {matches.length} programmes
                {cohortMeta && cohortMeta.tbcCount > 0
                  ? ` (${cohortMeta.tbcCount} TBC entries hidden)`
                  : ""}
              </p>
              <div className="max-h-[34rem] space-y-2 overflow-y-auto pr-1">
                {shown.map((entry) => {
                  const isSelected = entry.id === selectedId
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => selectProgramme(entry.id)}
                      className={cn(
                        cardVariants({ interactive: true }),
                        "w-full space-y-1 p-3 text-left",
                        isSelected &&
                          "bg-primary-subtle hover:bg-primary-subtle"
                      )}>
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 text-sm font-medium">
                          {entry.name}
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {fmtAu(entry.totals.total.au)} AU
                        </span>
                      </span>
                      {entry.group && (
                        <span className="text-muted-foreground block text-xs">
                          {entry.group}
                        </span>
                      )}
                      <span className="text-muted-foreground block text-xs">
                        {CATEGORY_SHORT_LABELS[entry.category]} ·{" "}
                        {entry.durationYears} years
                      </span>
                    </button>
                  )
                })}
                {shown.length === 0 && (
                  <div
                    className={cn(
                      cardVariants(),
                      "text-muted-foreground p-4 text-sm"
                    )}>
                    No programmes match these filters.
                  </div>
                )}
              </div>
            </div>

            <div>
              {selected ? (
                <ProgrammeDetail
                  entry={selected}
                  cohort={cohort}
                  cohortLabel={cohortFile.label}
                  footnotes={cohortFile.footnotes}
                  noPhysics={noPhysics}
                  onNoPhysicsChange={changeNoPhysics}
                />
              ) : (
                <div
                  className={cn(
                    cardVariants(),
                    "text-muted-foreground p-6 text-sm"
                  )}>
                  Pick a programme from the list to see its AU breakdown.
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="compare">
          <AuCompare cohort={cohort} />
        </TabsContent>

        <TabsContent value="progress">
          <AuProgress
            cohort={cohort}
            programmeId={selectedId}
            noPhysics={noPhysics}
            onProgrammeChange={selectProgramme}
            onNoPhysicsChange={changeNoPhysics}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}

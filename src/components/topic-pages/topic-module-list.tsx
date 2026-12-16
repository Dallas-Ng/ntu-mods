"use client"

import { useEffect, useMemo, useState } from "react"

import type { AllModule } from "@/types/mods"
import { track } from "@/lib/analytics"
import { formatCount } from "@/lib/format"
import { MODULE_LABELS } from "@/lib/module-labels"
import { unpackModules } from "@/lib/packed-modules"
import { cn } from "@/lib/utils"
import {
  useSeasonIndexes,
  type SeasonIndexes
} from "@/hooks/use-season-indexes"
import { cardVariants } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { SearchField } from "@/components/ui/search-field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger
} from "@/components/ui/select"
import ModsEmptyCard from "@/components/mods/mods-empty-card"
import { FilterChip } from "@/components/mods/mods-filter-chips"
import {
  ACTIVE,
  DaysPicker,
  FacetOptions,
  FACULTY_OPTIONS,
  FilterToggle,
  LEVEL_OPTIONS,
  summarise,
  summariseDays,
  summariseTime,
  TimePicker,
  type FacetKey
} from "@/components/mods/mods-filter-shared"
import ShowMore from "@/components/mods/show-more"
import { ModuleListRow } from "@/components/module-card"

/** Rows shown before "Show more"; also how many the page's JSON-LD lists. */
export const PAGE_SIZE = 50

/** "3.0" reads as "3" in the AU chips; "3.5" keeps its point. */
const formatAu = (au: string) => (au.endsWith(".0") ? au.slice(0, -2) : au)

/** "Any AU" is the only value that is not a specific AU. */
const ANY_AU = "all"

/** The label tests by id, looked up once rather than per module. */
const LABEL_TESTS = new Map<string, (module: AllModule) => boolean>(
  MODULE_LABELS.map((label) => [label.id, label.test])
)

/** The tests for the selected ids. An unknown id matches nothing. */
const testsFor = (labels: string[]) =>
  labels.map((id) => LABEL_TESTS.get(id) ?? (() => false))

interface FilterValues {
  term: string
  labelTests: ((module: AllModule) => boolean)[]
  au: string
  levels: string[]
  faculties: string[]
  days: number[]
  timeStart: string
  timeEnd: string
  indexes: SeasonIndexes
}

/**
 * Whether a module passes the filters. `term` is the query already trimmed and
 * lower-cased, so a list of many modules does that work once. Day and time
 * checks follow `filterModules` in `@/lib/filter-modules`.
 */
const matches = (module: AllModule, filters: FilterValues) => {
  const { term, labelTests, au, levels, faculties, days, indexes } = filters

  if (term && !`${module.code} ${module.title}`.toLowerCase().includes(term))
    return false
  if (!labelTests.every((test) => test(module))) return false
  if (au !== ANY_AU && module.au !== au) return false
  if (levels.length > 0 && !levels.includes(module.code.slice(2, 3)))
    return false
  if (faculties.length > 0 && !faculties.includes(module.faculty ?? ""))
    return false

  const mi = indexes[module.code]
  if (days.length > 0 && mi) {
    const matchesDays = Object.values(mi).some((slots) =>
      slots.every((slot) => days.includes(slot.day))
    )
    if (!matchesDays) return false
  }

  if (filters.timeStart !== "all" || filters.timeEnd !== "all") {
    const startNum =
      filters.timeStart !== "all" ? parseInt(filters.timeStart) : undefined
    const endNum =
      filters.timeEnd !== "all" ? parseInt(filters.timeEnd) : undefined
    if (mi) {
      const matchesTime = Object.values(mi).some((slots) =>
        slots.every((slot) => {
          const [startStr, endStr] = slot.time.split("-")
          const st = parseInt(startStr)
          const en = parseInt(endStr)
          return (
            (startNum === undefined || st >= startNum) &&
            (endNum === undefined || en <= endNum)
          )
        })
      )
      if (!matchesTime) return false
    }
  }

  return true
}

interface Props {
  /** The landing page path, used as the analytics `page` property. */
  page: string
  /** The modules, from `packModules`: far smaller in the HTML than objects. */
  packed: string
  year: string
  semester: string
}

/**
 * The interactive list on a landing page.
 *
 * Only the visible rows are rendered; "Show more" raises the count. Rendering
 * every row (hidden past the first 50) cost /bde about a second of hydration
 * and, even as bare links, 15 KB of compressed HTML, enough to drop it from 99
 * to 95 in Lighthouse mobile. Every module page stays crawlable through the
 * server-rendered directory on /mods and the sitemap.
 */
const TopicModuleList = ({ page, packed, year, semester }: Props) => {
  const modules = useMemo(() => unpackModules(packed), [packed])
  const [query, setQuery] = useState("")
  const [labels, setLabels] = useState<string[]>([])
  const [au, setAu] = useState<string>(ANY_AU)
  const [levels, setLevels] = useState<string[]>([])
  const [faculties, setFaculties] = useState<string[]>([])
  const [days, setDays] = useState<number[]>([])
  const [timeStart, setTimeStart] = useState("all")
  const [timeEnd, setTimeEnd] = useState("all")
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  // The label chips exist only when at least one module carries the label, so
  // a page never offers a filter that empties it.
  const availableLabels = useMemo(
    () => MODULE_LABELS.filter((label) => modules.some(label.test)),
    [modules]
  )

  const availableLevels = useMemo(
    () =>
      LEVEL_OPTIONS.filter((option) =>
        modules.some((module) => module.code.slice(2, 3) === option.value)
      ),
    [modules]
  )

  const availableFaculties = useMemo(
    () =>
      FACULTY_OPTIONS.filter((option) =>
        modules.some((module) => module.faculty === option.value)
      ),
    [modules]
  )

  const auOptions = useMemo(
    () =>
      [...new Set(modules.map((module) => module.au).filter(Boolean))].sort(
        (a, b) => Number(a) - Number(b)
      ),
    [modules]
  )

  const needsIndexes =
    days.length > 0 || timeStart !== "all" || timeEnd !== "all"
  const { indexes, isLoading } = useSeasonIndexes(year, semester, needsIndexes)

  const daySummary = summariseDays(days)
  const timeSummary = summariseTime(
    timeStart !== "all" ? timeStart : "",
    timeEnd !== "all" ? timeEnd : ""
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    const labelTests = testsFor(labels)
    return modules.filter((module) =>
      matches(module, {
        term,
        labelTests,
        au,
        levels,
        faculties,
        days,
        timeStart,
        timeEnd,
        indexes
      })
    )
  }, [
    modules,
    query,
    labels,
    au,
    levels,
    faculties,
    days,
    timeStart,
    timeEnd,
    indexes
  ])

  // Each button shows what the list would hold if it were the only change to
  // the current filters, so the numbers stay honest once other filters narrow
  // the set. A selected label keeps the current result count.
  const facetCounts = useMemo(() => {
    const labelCounts: Record<string, number> = {}
    const auCounts: Record<string, number> = {}
    const term = query.trim().toLowerCase()
    const selectedTests = testsFor(labels)
    const base = {
      term,
      au,
      levels,
      faculties,
      days,
      timeStart,
      timeEnd,
      indexes
    }

    for (const label of availableLabels) {
      const nextLabels = labels.includes(label.id)
        ? labels
        : [...labels, label.id]
      labelCounts[label.id] = modules.filter((module) =>
        matches(module, { ...base, labelTests: testsFor(nextLabels) })
      ).length
    }

    for (const option of auOptions) {
      auCounts[option] = modules.filter((module) =>
        matches(module, {
          ...base,
          labelTests: selectedTests,
          au: option
        })
      ).length
    }

    return { labelCounts, auCounts }
  }, [
    modules,
    query,
    labels,
    au,
    levels,
    faculties,
    days,
    timeStart,
    timeEnd,
    indexes,
    availableLabels,
    auOptions
  ])

  const countOption = (key: FacetKey, value: string) => {
    if (key !== "moduleLevel" && key !== "moduleFaculty") return 0
    const term = query.trim().toLowerCase()
    return modules.filter((module) =>
      matches(module, {
        term,
        labelTests: testsFor(labels),
        au,
        levels: key === "moduleLevel" ? [value] : levels,
        faculties: key === "moduleFaculty" ? [value] : faculties,
        days,
        timeStart,
        timeEnd,
        indexes
      })
    ).length
  }

  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [query, labels, au, levels, faculties, days, timeStart, timeEnd])

  const toggleLabel = (id: string) => {
    track("landing_page_filter_changed", { page, filter: "label", value: id })
    setLabels((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id]
    )
  }

  const changeAu = (next: string) => {
    if (next === au) return
    track("landing_page_filter_changed", {
      page,
      filter: "au",
      value: next
    })
    setAu(next)
  }

  const changeLevels = (next: string[]) => {
    setLevels(next)
    track("landing_page_filter_changed", {
      page,
      filter: "level",
      value: next.join(",")
    })
  }

  const changeFaculties = (next: string[]) => {
    setFaculties(next)
    track("landing_page_filter_changed", {
      page,
      filter: "faculty",
      value: next.join(",")
    })
  }

  const changeDays = (next: number[]) => {
    setDays(next)
    track("landing_page_filter_changed", {
      page,
      filter: "days",
      value: next.join(",")
    })
  }

  const changeTime = (key: string, value: string) => {
    if (key === "moduleTimeStart") {
      if (value === timeStart) return
      setTimeStart(value)
      track("landing_page_filter_changed", {
        page,
        filter: "time_start",
        value
      })
    } else if (key === "moduleTimeEnd") {
      if (value === timeEnd) return
      setTimeEnd(value)
      track("landing_page_filter_changed", {
        page,
        filter: "time_end",
        value
      })
    }
  }

  const clearTime = () => {
    setTimeStart("all")
    setTimeEnd("all")
    track("landing_page_filter_changed", {
      page,
      filter: "time",
      value: "clear"
    })
  }

  const clearFilters = () => {
    setQuery("")
    setLabels([])
    setAu(ANY_AU)
    setLevels([])
    setFaculties([])
    setDays([])
    setTimeStart("all")
    setTimeEnd("all")
    track("landing_page_filter_changed", {
      page,
      filter: "all",
      value: "clear"
    })
  }

  const hasActiveFilters =
    query !== "" ||
    labels.length > 0 ||
    au !== ANY_AU ||
    levels.length > 0 ||
    faculties.length > 0 ||
    days.length > 0 ||
    timeStart !== "all" ||
    timeEnd !== "all"

  const countLabel =
    filtered.length === modules.length
      ? `${formatCount(filtered.length)} ${
          filtered.length === 1 ? "module" : "modules"
        }`
      : `${formatCount(filtered.length)} of ${formatCount(modules.length)} modules`

  const statusLabel =
    isLoading && needsIndexes
      ? `${countLabel} · Loading class times…`
      : countLabel
  const levelSummary = summarise("moduleLevel", levels, LEVEL_OPTIONS)
  const facultySummary = summarise("moduleFaculty", faculties, FACULTY_OPTIONS)

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <SearchField
          autoComplete="off"
          aria-label="Search these modules"
          placeholder="Search by module name or code…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        <div className="flex flex-wrap items-center gap-2">
          {availableLevels.length > 1 && (
            <FilterChip
              label={levelSummary ? `Level: ${levelSummary}` : "Level"}
              active={levels.length > 0}>
              <FacetOptions
                facet="moduleLevel"
                options={availableLevels}
                selected={levels}
                countOption={countOption}
                onChange={changeLevels}
              />
            </FilterChip>
          )}

          {availableFaculties.length > 1 && (
            <FilterChip
              label={facultySummary ? `School: ${facultySummary}` : "School"}
              active={faculties.length > 0}>
              <FacetOptions
                facet="moduleFaculty"
                options={availableFaculties}
                selected={faculties}
                countOption={countOption}
                onChange={changeFaculties}
              />
            </FilterChip>
          )}

          <FilterChip
            wide
            label={days.length > 0 ? `Days: ${daySummary}` : "Days"}
            active={days.length > 0}>
            <DaysPicker days={days} onChange={changeDays} />
          </FilterChip>

          <FilterChip
            wide
            label={timeSummary ? `Time: ${timeSummary}` : "Time"}
            active={Boolean(timeSummary)}>
            <TimePicker
              from={timeStart}
              to={timeEnd}
              onChange={changeTime}
              onClear={timeSummary ? clearTime : undefined}
            />
          </FilterChip>

          {auOptions.length > 0 && (
            <Select value={au} onValueChange={changeAu}>
              <SelectTrigger
                size="sm"
                aria-label="Filter by academic units"
                className={cn(
                  "hover:bg-accent hover:text-accent-foreground w-auto shrink-0 gap-1.5 rounded-full px-3 font-medium shadow-xs",
                  au !== ANY_AU &&
                    cn(ACTIVE, "[&_svg:not([class*='text-'])]:text-background")
                )}>
                {au === ANY_AU ? "AU" : `AU: ${formatAu(au)}`}
              </SelectTrigger>
              <SelectContent align="start">
                <SelectItem value={ANY_AU}>Any AU</SelectItem>
                {auOptions.map((option) => {
                  const count = facetCounts.auCounts[option] ?? 0
                  return (
                    <SelectItem
                      key={option}
                      value={option}
                      disabled={count === 0}
                      // Stretch the item text so the count sits at the right.
                      className="*:[span]:last:flex-1 *:[span]:last:justify-between">
                      {formatAu(option)} AU
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {count}
                      </span>
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          )}

          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground h-8 rounded-full px-3"
              onClick={clearFilters}>
              Clear all
            </Button>
          )}
        </div>

        {availableLabels.length > 0 && (
          <div
            role="group"
            aria-label="Filter by label"
            className="flex flex-wrap gap-2">
            {availableLabels.map((label) => {
              const count = facetCounts.labelCounts[label.id] ?? 0
              const selected = labels.includes(label.id)
              return (
                <FilterToggle
                  key={label.id}
                  pressed={selected}
                  title={label.description}
                  disabled={count === 0 && !selected}
                  onClick={() => toggleLabel(label.id)}>
                  {label.label}
                  <span className="text-xs tabular-nums">{count}</span>
                </FilterToggle>
              )
            })}
          </div>
        )}
      </div>

      <p role="status" className="text-muted-foreground text-sm tabular-nums">
        {statusLabel}
      </p>

      {filtered.length === 0 ? (
        <ModsEmptyCard compact onReset={clearFilters} />
      ) : (
        <>
          <div className={cn(cardVariants(), "overflow-hidden")}>
            {filtered.slice(0, visibleCount).map((module, i) => (
              <div
                key={module.code}
                className="border-background border-b-2 last:border-b-0"
                onClickCapture={(event) => {
                  if ((event.target as HTMLElement).closest("a")) {
                    track("landing_page_module_clicked", {
                      page,
                      code: module.code,
                      position: i + 1
                    })
                  }
                }}>
                <ModuleListRow
                  code={module.code}
                  moduleData={module}
                  year={year}
                  semester={semester}
                  landingPage={page}
                />
              </div>
            ))}
          </div>

          {visibleCount < filtered.length && (
            <ShowMore
              className="pt-1"
              shown={visibleCount}
              total={filtered.length}
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            />
          )}
        </>
      )}
    </div>
  )
}

export default TopicModuleList

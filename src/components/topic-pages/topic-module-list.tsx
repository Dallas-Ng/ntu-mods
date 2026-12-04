"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Search } from "lucide-react"

import type { AllModule } from "@/types/mods"
import { track } from "@/lib/analytics"
import { formatCount } from "@/lib/format"
import { MODULE_LABELS } from "@/lib/module-labels"
import { cn } from "@/lib/utils"
import { useTimetable } from "@/hooks/use-timetable"
import { Button } from "@/components/ui/button"
import { cardVariants, controlOnCard } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import ModsAddToTimetableButton from "@/components/mods/mods-add-to-timetable-button"
import ModsFavouriteButton from "@/components/mods/mods-favourite-button"
import { ModuleListRow } from "@/components/module-card"

const PAGE_SIZE = 50

/** "3.0" reads as "3" in the AU chips; "3.5" keeps its point. */
const formatAu = (au: string) => (au.endsWith(".0") ? au.slice(0, -2) : au)

interface Props {
  /** The landing page path, used as the analytics `page` property. */
  page: string
  modules: AllModule[]
  year: string
  semester: string
}

/**
 * The interactive list on a landing page.
 *
 * Every module row is rendered into the prerendered HTML, including the ones
 * below the fold: rows past the first 50 get the `hidden` class until "Show
 * more" raises the visible count. That keeps every module link crawlable and
 * usable without JavaScript, at the cost of mounting the rows up front. It is a
 * fixed, curated list, so the trade is deliberate.
 */
const TopicModuleList = ({ page, modules, year, semester }: Props) => {
  const [query, setQuery] = useState("")
  const [labels, setLabels] = useState<string[]>([])
  const [aus, setAus] = useState<string[]>([])
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)

  const { timetables } = useTimetable()
  const addedBefore = useRef<Set<string> | null>(null)
  const userInteracted = useRef(false)

  const moduleCodes = useMemo(
    () => new Set(modules.map((module) => module.code)),
    [modules]
  )

  // The label chips exist only when at least one module carries the label, so
  // a page never offers a filter that empties it.
  const availableLabels = useMemo(
    () => MODULE_LABELS.filter((label) => modules.some(label.test)),
    [modules]
  )

  const auOptions = useMemo(
    () =>
      [...new Set(modules.map((module) => module.au).filter(Boolean))].sort(
        (a, b) => Number(a) - Number(b)
      ),
    [modules]
  )

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return modules.filter((module) => {
      if (
        term &&
        !`${module.code} ${module.title}`.toLowerCase().includes(term)
      )
        return false

      if (
        labels.length > 0 &&
        !labels.every((id) => {
          const label = MODULE_LABELS.find((item) => item.id === id)
          return label ? label.test(module) : false
        })
      )
        return false

      if (aus.length > 0 && !aus.includes(module.au)) return false
      return true
    })
  }, [modules, query, labels, aus])

  useEffect(() => {
    setVisibleCount(PAGE_SIZE)
  }, [query, labels, aus])

  // Additions happen inside the add-to-timetable button, so watch the plans
  // rather than the button. Only count a module this page lists, and only
  // after a click here, so a returning visitor's saved plan is not mistaken
  // for a fresh add.
  useEffect(() => {
    const current = new Set<string>()
    for (const plan of timetables) {
      for (const code of Object.keys(plan)) current.add(code)
    }

    if (addedBefore.current && userInteracted.current) {
      for (const code of current) {
        if (!addedBefore.current.has(code) && moduleCodes.has(code)) {
          track("landing_page_module_added", { page, code })
        }
      }
    }
    addedBefore.current = current
  }, [timetables, moduleCodes, page])

  const changeLabels = (next: string[]) => {
    const added = next.find((value) => !labels.includes(value))
    const removed = labels.find((value) => !next.includes(value))
    const value = added ?? removed
    if (value) {
      track("landing_page_filter_changed", {
        page,
        filter: "label",
        value
      })
    }
    setLabels(next)
  }

  const changeAus = (next: string[]) => {
    const added = next.find((value) => !aus.includes(value))
    const removed = aus.find((value) => !next.includes(value))
    const value = added ?? removed
    if (value) {
      track("landing_page_filter_changed", {
        page,
        filter: "au",
        value
      })
    }
    setAus(next)
  }

  const clearFilters = () => {
    setQuery("")
    setLabels([])
    setAus([])
    track("landing_page_filter_changed", {
      page,
      filter: "all",
      value: "clear"
    })
  }

  const countLabel =
    filtered.length === modules.length
      ? `${formatCount(filtered.length)} ${
          filtered.length === 1 ? "module" : "modules"
        }`
      : `${formatCount(filtered.length)} of ${formatCount(modules.length)} modules`

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            className="pl-9"
            type="search"
            autoComplete="off"
            aria-label="Search these modules"
            placeholder="Search by module name or code…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
          {availableLabels.length > 0 && (
            <ToggleGroup
              type="multiple"
              spacing={1}
              value={labels}
              onValueChange={changeLabels}
              aria-label="Filter by label"
              className="flex-nowrap">
              {availableLabels.map((label) => {
                const count = modules.filter(label.test).length
                return (
                  <ToggleGroupItem
                    key={label.id}
                    value={label.id}
                    title={label.description}
                    className="bg-muted text-foreground data-[state=on]:bg-primary-subtle data-[state=on]:text-foreground h-8 rounded-full px-3">
                    {label.label}
                    <span className="text-xs tabular-nums">{count}</span>
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          )}

          {auOptions.length > 0 && (
            <ToggleGroup
              type="multiple"
              spacing={1}
              value={aus}
              onValueChange={changeAus}
              aria-label="Filter by academic units"
              className="flex-nowrap">
              {auOptions.map((au) => {
                const count = modules.filter(
                  (module) => module.au === au
                ).length
                return (
                  <ToggleGroupItem
                    key={au}
                    value={au}
                    className="bg-muted text-foreground data-[state=on]:bg-primary-subtle data-[state=on]:text-foreground h-8 rounded-full px-3">
                    {formatAu(au)} AU
                    <span className="text-xs tabular-nums">{count}</span>
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          )}
        </div>
      </div>

      <p role="status" className="text-muted-foreground text-sm tabular-nums">
        {countLabel}
      </p>

      {filtered.length === 0 ? (
        <div className="bg-muted space-y-3 rounded-2xl p-4">
          <p className="text-sm">No modules match those filters.</p>
          <Button variant="outline" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      ) : (
        <>
          <div className={cn(cardVariants(), "overflow-hidden")}>
            {filtered.map((module, i) => (
              <div
                key={module.code}
                className={cn(
                  "border-background border-b-2 last:border-b-0",
                  i >= visibleCount && "hidden"
                )}
                onClickCapture={(event) => {
                  userInteracted.current = true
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
                  timetableButton={
                    <ModsAddToTimetableButton
                      moduleKey={module.code}
                      year={year}
                      semester={semester}
                      showText={false}
                      triggerClassName={cn(
                        controlOnCard,
                        "text-muted-foreground size-8 rounded-full p-0 motion-safe:enabled:active:scale-[0.96]"
                      )}
                      triggerVariant="ghost"
                    />
                  }
                  favouriteButton={
                    <ModsFavouriteButton
                      moduleKey={module.code}
                      className={cn(
                        controlOnCard,
                        "size-8 rounded-full motion-safe:enabled:active:scale-[0.96]"
                      )}
                    />
                  }
                />
              </div>
            ))}
          </div>

          {visibleCount < filtered.length && (
            <div className="flex flex-col items-center gap-2 pt-1">
              <p className="text-muted-foreground text-xs tabular-nums">
                Showing {formatCount(visibleCount)} of{" "}
                {formatCount(filtered.length)}
              </p>
              <Button
                variant="outline"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}>
                Show more
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default TopicModuleList

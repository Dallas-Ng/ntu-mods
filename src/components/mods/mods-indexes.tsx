"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { CalendarDays, Table2 } from "lucide-react"

import { useVacancyHistory } from "@/hooks/use-vacancy-history"
import { useCourseVacancies } from "@/hooks/use-vacancies"
import { cn } from "@/lib/utils"

import { cardVariants } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SectionHeading } from "@/components/header"

import ModsIndexTable from "./mods-index-table"
import {
  EMPTY_INDEX_FILTERS,
  filterIndexes,
  IndexFilterRow,
  NoMatchingIndexes,
  ownSessions,
  type IndexFilters
} from "./mods-index-filters"
import ModsIndexesTable from "./mods-vacancies"

/** The viewer's choice, kept per browser. */
const STORAGE_KEY = "mods-index-view"

type IndexView = "table" | "timetable"

const isIndexView = (value: string | null): value is IndexView =>
  value === "table" || value === "timetable"

interface Props {
  moduleKey: string
  /** "2026_2": vacancies only show for the semester NTU is registering. */
  semester: string
  indexes: Record<string, Index[]>
  /** Only the current offering has vacancy numbers to show. */
  showVacancies: boolean
  /** The timetable grid as static HTML: the server and first client render. */
  children?: ReactNode
}

/**
 * The module's indexes: a table of classes and places, or the timetable grid,
 * picked with a toggle. One filter row applies to both views. The choice is
 * remembered per browser, after mount, so the server and first client render
 * always agree on the table.
 */
const ModsIndexes = ({
  moduleKey,
  semester,
  indexes,
  showVacancies,
  children
}: Props) => {
  const [view, setView] = useState<IndexView>("table")
  const [filters, setFilters] = useState<IndexFilters>(EMPTY_INDEX_FILTERS)
  // False for the server render and the first client render, so the static
  // grid from Astro hydrates without a mismatch. True once mounted.
  const [mounted, setMounted] = useState(false)
  const course = useCourseVacancies(moduleKey, semester, showVacancies)
  const fillTimes = useVacancyHistory(moduleKey, semester)

  useEffect(() => {
    setMounted(true)
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (isIndexView(saved)) setView(saved)
    } catch {
      // Storage can be blocked; the default view still works.
    }
  }, [])

  const changeView = (next: string) => {
    const value: IndexView = next === "timetable" ? "timetable" : "table"
    setView(value)
    try {
      localStorage.setItem(STORAGE_KEY, value)
    } catch {
      // The choice just does not persist.
    }
  }

  const hasIndexes = Object.keys(indexes).length > 0
  // Own classes come from the unfiltered indexes, so a filter that leaves one
  // index does not make its lectures look like its own classes.
  const own = useMemo(() => ownSessions(indexes), [indexes])
  const filtered = useMemo(
    () => filterIndexes(indexes, own, filters, course),
    [indexes, own, filters, course]
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <SectionHeading>Available indexes</SectionHeading>
        <Tabs
          value={view}
          onValueChange={changeView}
          className="w-full sm:w-64">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="table">
              <Table2 className="size-4" aria-hidden />
              Table
            </TabsTrigger>
            <TabsTrigger value="timetable">
              <CalendarDays className="size-4" aria-hidden />
              Timetable
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {hasIndexes && (
        <IndexFilterRow
          filters={filters}
          onChange={setFilters}
          hasVacancies={Boolean(course)}
          updatedAt={course ? course.at : null}
        />
      )}

      <div hidden={view !== "table"}>
        {hasIndexes ? (
          <ModsIndexesTable
            indexes={filtered}
            own={own}
            course={course}
            fillTimes={fillTimes}
          />
        ) : (
          <div className={cn(cardVariants(), "p-5 text-center text-sm")}>
            <p className="text-muted-foreground">
              No indexes available for this semester
            </p>
          </div>
        )}
      </div>

      <div hidden={view !== "timetable"}>
        {/* Astro's children are static HTML. Keep them for the server render
            and the first client render, then swap in the live grid: its scroll
            fades, hover highlighting and tooltips need client-side measurement
            and state that static HTML never gets. */}
        {mounted && hasIndexes ? (
          Object.keys(filtered).length > 0 ? (
            <ModsIndexTable indexes={filtered} />
          ) : (
            <NoMatchingIndexes hasVacancies={Boolean(course)} />
          )
        ) : (
          children
        )}
      </div>
    </div>
  )
}

export default ModsIndexes

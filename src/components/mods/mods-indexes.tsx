"use client"

import { useEffect, useState, type ReactNode } from "react"

import { cn } from "@/lib/utils"

import { cardVariants } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SectionHeading } from "@/components/header"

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
  /** The timetable grid, rendered by Astro so it is not hydrated. */
  children?: ReactNode
}

/**
 * The module's indexes: a table of classes and places, or the timetable grid,
 * picked with a toggle. The choice is remembered per browser, after mount, so
 * the server and first client render always agree on the table.
 */
const ModsIndexes = ({
  moduleKey,
  semester,
  indexes,
  showVacancies,
  children
}: Props) => {
  const [view, setView] = useState<IndexView>("table")

  useEffect(() => {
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <SectionHeading>Available indexes</SectionHeading>
        <Tabs value={view} onValueChange={changeView}>
          <TabsList>
            <TabsTrigger value="table">Table</TabsTrigger>
            <TabsTrigger value="timetable">Timetable</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div hidden={view !== "table"}>
        {hasIndexes ? (
          <ModsIndexesTable
            moduleKey={moduleKey}
            semester={semester}
            indexes={indexes}
            showVacancies={showVacancies}
          />
        ) : (
          <div className={cn(cardVariants(), "p-5 text-center text-sm")}>
            <p className="text-muted-foreground">
              No indexes available for this semester
            </p>
          </div>
        )}
      </div>

      <div hidden={view !== "timetable"}>{children}</div>
    </div>
  )
}

export default ModsIndexes

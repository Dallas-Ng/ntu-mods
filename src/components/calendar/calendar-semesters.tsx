import { useMemo, type ReactNode } from "react"

import { useHydrated } from "@/hooks/use-hydrated"
import type { AcademicYearCalendar } from "@/lib/academic-calendar"
import {
  keyDates,
  monthKey,
  monthsView,
  semesterMonths,
  type DayCategory,
  type WeekKind
} from "@/lib/academic-calendar-days"
import { semesterName, semesterSpan } from "@/lib/academic-calendar-events"
import { formatRange } from "@/lib/calendar-format"
import { formatAcademicYearSlash } from "@/lib/semesters"
import { singaporeToday } from "@/lib/singapore-time"
import { cn } from "@/lib/utils"
import { SectionHeading } from "@/components/header"

export interface CalendarProps {
  calendars: AcademicYearCalendar[]
}

/**
 * Colour is kept for the days that differ: an ordinary teaching day is a plain
 * number. Recess and exam weeks are one band across the week, a day with no
 * classes is a solid green chip, and a dot marks a day that is only partly
 * affected (green) or has an event (blue). Days outside the semester are
 * muted.
 */
export const BAND: Partial<Record<WeekKind, string>> = {
  // The light theme's warning is a dark brown, which tints to mud.
  recess: "bg-warning-subtle dark:bg-warning/35",
  exams: "bg-destructive/25 dark:bg-destructive/40"
}
export const HOLIDAY = "bg-success text-background font-semibold"
export const DOT: Partial<Record<DayCategory, string>> = {
  partial: "bg-success",
  event: "bg-primary"
}
/** The mark a group of dates has in the grid, beside its name in the list. */
export const Swatch = ({ category }: { category: DayCategory }) => (
  <span
    aria-hidden
    className="flex size-3 shrink-0 items-center justify-center">
    <span
      className={cn(
        DOT[category]
          ? cn("size-1.5 rounded-full", DOT[category])
          : cn(
              "size-3 rounded-sm",
              category === "holiday" ? HOLIDAY : BAND[category as WeekKind]
            )
      )}
    />
  </span>
)

/** Each semester with its months and dates; semesters that are over go last. */
export const useSemesterBlocks = (calendars: AcademicYearCalendar[]) => {
  const hydrated = useHydrated()
  const today = hydrated ? singaporeToday() : undefined
  const blocks = useMemo(() => {
    const all = calendars.flatMap((calendar) =>
      Object.entries(calendar.semesters).map(([code, sem]) => {
        const months = semesterMonths(sem)
        return {
          code,
          calendar,
          sem,
          months,
          dates: keyDates(calendar, sem),
          ...(today && monthsView(months.map(monthKey), today))
        }
      })
    )
    // The page's inline script orders them with CSS before first paint, so
    // this only makes the DOM match what is shown.
    return [...all.filter((b) => !b.past), ...all.filter((b) => b.past)]
  }, [calendars, today])
  return { blocks, today }
}

export type Block = ReturnType<typeof useSemesterBlocks>["blocks"][number]

/** Each semester under its heading and dates. */
export const Semesters = ({
  blocks,
  children
}: {
  blocks: Block[]
  children: (block: Block) => ReactNode
}) => (
  <div className="flex flex-col gap-8">
    {blocks.map((block) => {
      const id = `s${block.code.replace(";", "-")}`
      const span = semesterSpan(block.sem)
      return (
        <section
          key={block.code}
          aria-labelledby={id}
          data-semester={block.code}
          className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <SectionHeading id={id}>
              {semesterName(block.code)},{" "}
              {formatAcademicYearSlash(String(block.calendar.academicYear))}
              {block.calendar.indicative ? " (provisional)" : ""}
            </SectionHeading>
            {span && (
              <p className="text-muted-foreground text-sm tabular-nums">
                {formatRange(span.start, span.end)}
              </p>
            )}
          </div>
          {children(block)}
        </section>
      )
    })}
  </div>
)

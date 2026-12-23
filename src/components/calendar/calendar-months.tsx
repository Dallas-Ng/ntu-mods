import { useState, type CSSProperties } from "react"

import type {
  AcademicYearCalendar,
  SemesterCalendar
} from "@/lib/academic-calendar"
import {
  dayNotes,
  mondayOf,
  monthKey,
  weekLabel,
  type DayCategory,
  type KeyDate,
  type MonthGrid
} from "@/lib/academic-calendar-days"
import {
  addDays,
  parseUtcDate,
  semesterName,
  toIsoDate
} from "@/lib/academic-calendar-events"
import {
  formatDayShort,
  formatRangeInYear,
  weekdayShort
} from "@/lib/calendar-format"
import { cn } from "@/lib/utils"
import { SectionHeading } from "@/components/header"
import { cardVariants } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider
} from "@/components/ui/tooltip"

import {
  BAND,
  DOT,
  HOLIDAY,
  Semesters,
  Swatch,
  useSemesterBlocks,
  type Block,
  type CalendarProps
} from "./calendar-semesters"

const TODAY = "bg-foreground text-background font-semibold rounded-full"

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
]

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"]

type Highlight = Set<string> | undefined

interface DayProps {
  iso: string
  weekLong?: string
  /** On a recess or exam band, which runs through the weekend. */
  onBand: boolean
  calendar: AcademicYearCalendar
  today: boolean
  highlight: Highlight
  style: CSSProperties
}

const Day = ({
  iso,
  weekLong,
  onBand,
  calendar,
  today,
  highlight,
  style
}: DayProps) => {
  const notes = dayNotes(calendar, iso)
  const holiday = notes.some((n) => n.type === "holiday")
  const inWeek = onBand || !["Sat", "Sun"].includes(weekdayShort(iso))
  const hit = highlight?.has(iso)
  const className = cn(
    "relative mx-auto flex aspect-square w-full max-w-6 items-center justify-center self-center rounded-lg text-xs tabular-nums",
    onBand && "rounded-md",
    today
      ? TODAY
      : holiday
        ? HOLIDAY
        : !(inWeek && weekLong) && "text-muted-foreground",
    // On a band, dimming everything else is enough; rings would collide.
    hit && !onBand && "outline-foreground outline-2",
    hit === false && "opacity-30 contrast-more:opacity-100"
  )
  const partial = notes.some((n) => n.type !== "event")
  const label = [
    formatDayShort(iso),
    inWeek && weekLong,
    ...notes.map((n) => n.text),
    today && "Today"
  ]
    .filter(Boolean)
    .join(". ")
  const number = Number(iso.slice(8))

  if (notes.length === 0)
    return (
      <div
        role="gridcell"
        aria-label={label}
        className={className}
        style={style}>
        {number}
      </div>
    )

  return (
    <div role="gridcell" className="contents">
      <Tooltip>
        <TooltipTrigger
          aria-label={label}
          style={style}
          className={cn(
            className,
            "outline-foreground hover:opacity-100 hover:outline-2 focus-visible:opacity-100 focus-visible:outline-2"
          )}>
          {number}
          {!holiday && (
            <span
              aria-hidden
              className={cn(
                "absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full",
                today ? "bg-current" : DOT[partial ? "partial" : "event"]
              )}
            />
          )}
        </TooltipTrigger>
        <TooltipContent sideOffset={4} className="max-w-64 space-y-1">
          <p className="font-semibold">{formatDayShort(iso)}</p>
          {weekLong && inWeek && <p>{weekLong}</p>}
          <ul className="space-y-1">
            {notes.map((n) => (
              <li key={n.text}>{n.text}</li>
            ))}
          </ul>
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

interface MonthProps {
  grid: MonthGrid
  calendar: AcademicYearCalendar
  sem: SemesterCalendar
  today?: string
  /** On a phone, whether its tab is chosen; undefined until known. */
  open?: boolean
  highlight: Highlight
  onHighlight: (dates: Highlight) => void
  /** The month's own dates, shown under the grid on a phone. */
  dates: KeyDate[]
}

const Month = ({
  grid,
  calendar,
  sem,
  today,
  open,
  highlight,
  onHighlight,
  dates
}: MonthProps) => {
  const name = `${MONTH_NAMES[grid.month - 1]} ${grid.year}`
  const month = monthKey(grid)
  const rows = grid.rows.map((row, i) => ({
    row,
    week: weekLabel(sem, row.monday),
    first: row.days.findIndex((iso) => iso !== null),
    last: row.days.findLastIndex((iso) => iso !== null),
    // Row 1 is the weekday names.
    gridRow: i + 2,
    dimmed: highlight && !row.days.some((iso) => iso && highlight.has(iso))
  }))

  return (
    <section
      id={`month-${month}`}
      aria-label={name}
      data-calendar-card={month}
      data-open={open}
      className={cardVariants({
        className: "min-w-0 self-start px-3 pt-3 pb-3 lg:px-4"
      })}>
      <SectionHeading as="h3" className="hidden pb-2 md:block">
        {MONTH_NAMES[grid.month - 1]}
      </SectionHeading>
      <div
        role="grid"
        aria-label={name}
        className="grid auto-rows-[1.75rem] grid-cols-[1.25rem_repeat(7,minmax(0,1fr))] gap-x-1 gap-y-0.5 md:auto-rows-auto md:grid-rows-[repeat(7,1.75rem)]">
        <div role="row" className="contents">
          <div
            role="columnheader"
            aria-label="Teaching week"
            className="text-muted-foreground flex items-center justify-center text-xs">
            Wk
          </div>
          {WEEKDAYS.map((d, i) => (
            <div
              key={i}
              role="columnheader"
              className="text-muted-foreground flex items-center justify-center text-xs font-medium">
              {d}
            </div>
          ))}
        </div>
        {/* Behind the days, and outside the rows so each row holds only cells.
            Everything below is placed by hand so the two can overlap. */}
        {rows.map(({ row, week, first, last, gridRow, dimmed }) => {
          const band = week && BAND[week.kind]
          if (!band) return null
          return (
            <div
              key={row.monday}
              aria-hidden
              data-week-band={week.kind}
              style={{
                gridRow,
                gridColumn: `${first + 2} / ${last + 3}`,
                marginInline: bandInset(last - first + 1)
              }}
              className={cn(
                "rounded-lg",
                band,
                dimmed && "opacity-30 contrast-more:opacity-100"
              )}
            />
          )
        })}
        {rows.map(({ row, week, first, gridRow, dimmed }) => {
          const onBand = !!week && !!BAND[week.kind]
          const current = !!today && mondayOf(today) === row.monday
          return (
            <div key={row.monday} role="row" className="contents">
              <div
                role="rowheader"
                aria-label={week?.long ?? "Outside the semester"}
                style={{ gridRow, gridColumn: 1 }}
                className={cn(
                  "text-muted-foreground flex items-center justify-center text-xs tabular-nums",
                  onBand && "text-foreground font-medium",
                  current && "text-foreground font-semibold",
                  dimmed && "opacity-30 contrast-more:opacity-100"
                )}>
                {/* A teaching week with only its weekend here is named next door. */}
                {(onBand || first < 5) && week?.short}
              </div>
              {row.days.map((iso, column) => {
                const style = { gridRow, gridColumn: column + 2 }
                return iso ? (
                  <Day
                    key={iso}
                    iso={iso}
                    weekLong={week?.long}
                    onBand={onBand}
                    calendar={calendar}
                    today={iso === today}
                    highlight={highlight}
                    style={style}
                  />
                ) : (
                  <div key={column} role="gridcell" aria-hidden style={style} />
                )
              })}
            </div>
          )
        })}
      </div>
      {dates.length > 0 && (
        <div data-month-dates className="mt-2 md:hidden">
          <KeyDateList dates={dates} onHighlight={onHighlight} />
        </div>
      )}
    </section>
  )
}

/** The days a listed date covers in the grid; a band runs to its Sunday. */
const highlightOf = ({ start, end, category }: KeyDate) => {
  const dates = new Set<string>()
  const last =
    category === "recess" || category === "exams"
      ? toIsoDate(addDays(parseUtcDate(mondayOf(end)), 6))
      : end
  for (let d = parseUtcDate(start); toIsoDate(d) <= last; d = addDays(d, 1))
    dates.add(toIsoDate(d))
  return dates
}

interface KeyDateListProps {
  dates: KeyDate[]
  onHighlight: (dates: Highlight) => void
}

/** Dates in order; each mark matches the grid, so the list explains it too. */
const KeyDateList = ({ dates, onHighlight }: KeyDateListProps) => {
  const clear = () => onHighlight(undefined)
  return (
    <ul className="-mx-2">
      {dates.map((date) => {
        const highlight = () => onHighlight(highlightOf(date))
        return (
          <li key={`${date.start}-${date.name}`}>
            <button
              type="button"
              onMouseEnter={highlight}
              onFocus={highlight}
              onMouseLeave={clear}
              onBlur={clear}
              className="hover:bg-accent outline-foreground flex w-full items-start gap-3 rounded-lg px-2 py-1 text-left focus-visible:outline-2">
              <span className="flex h-5 items-center">
                <Swatch category={date.category} />
              </span>
              <span className="min-w-0 break-words">
                <span data-name className="block text-sm font-medium">
                  {date.name}
                </span>
                <span className="text-muted-foreground block text-xs tabular-nums">
                  {formatRangeInYear(date.start, date.end)}
                  {date.detail && ` · ${date.detail}`}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Ends a band the same small gap past its first and last chip as above and
 * below them, however wide the columns are. The percentage is the band's
 * width.
 */
const bandInset = (days: number) =>
  `max(-2px, ((100% - ${days - 1} * 0.25rem) / ${days} - 1.5rem) / 2 - 2px)`

/** The mark on a month's tab, so recess and exams show without opening it. */
const TAB_MARK: Partial<Record<DayCategory, string>> = {
  recess: "bg-warning",
  exams: "bg-destructive"
}

/**
 * A semester's month grids with their dates: in one list beside them where
 * there is room. A phone shows one month at a time, picked from tabs, with that
 * month's dates under it.
 */
const SemesterMonths = ({
  block: { code, calendar, sem, months, dates, openMonth },
  today
}: {
  block: Block
  today?: string
}) => {
  const [highlight, setHighlight] = useState<Highlight>()
  const [picked, setPicked] = useState<string>()
  const open = picked ?? openMonth
  const items = months.map((grid) => {
    const month = monthKey(grid)
    return {
      grid,
      month,
      dates: dates.filter(
        (d) => d.start.slice(0, 7) <= month && month <= d.end.slice(0, 7)
      )
    }
  })

  return (
    <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,30%)] lg:grid-cols-[minmax(0,1fr)_17rem]">
      <Tabs value={open ?? ""} onValueChange={setPicked} className="md:hidden">
        <TabsList
          aria-label={`Month, ${semesterName(code)}`}
          className="w-full group-data-[orientation=horizontal]/tabs:h-11">
          {items.map(({ grid, month, dates }) => {
            const name = MONTH_NAMES[grid.month - 1]
            const week = dates.find((d) => TAB_MARK[d.category])
            return (
              <TabsTrigger
                key={month}
                value={month}
                aria-controls={`month-${month}`}
                aria-label={week ? `${name}, ${week.name}` : name}>
                {name.slice(0, 3)}
                {week && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute bottom-0.5 h-0.5 w-4 rounded-full",
                      TAB_MARK[week.category]
                    )}
                  />
                )}
              </TabsTrigger>
            )
          })}
        </TabsList>
      </Tabs>
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[repeat(auto-fill,minmax(min(100%,14.5rem),1fr))]">
        {items.map(({ grid, month, dates }) => (
          <Month
            key={month}
            grid={grid}
            calendar={calendar}
            sem={sem}
            today={today}
            open={open ? open === month : undefined}
            highlight={highlight}
            onHighlight={setHighlight}
            dates={dates}
          />
        ))}
      </div>
      {dates.length > 0 && (
        <aside
          aria-label={`Dates to know, ${semesterName(code)}`}
          data-calendar-dates
          className={cardVariants({
            className:
              "hidden min-w-0 self-start px-3 pt-3 pb-3 md:block lg:px-4"
          })}>
          <SectionHeading as="h3" className="pb-2">
            Dates to know
          </SectionHeading>
          <KeyDateList dates={dates} onHighlight={setHighlight} />
        </aside>
      )}
    </div>
  )
}

const CalendarMonths = ({ calendars }: CalendarProps) => {
  const { blocks, today } = useSemesterBlocks(calendars)
  return (
    <TooltipProvider delayDuration={200}>
      <Semesters blocks={blocks}>
        {(block) => <SemesterMonths block={block} today={today} />}
      </Semesters>
    </TooltipProvider>
  )
}

export default CalendarMonths

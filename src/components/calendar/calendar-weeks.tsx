import {
  mondayOf,
  semesterWeeks,
  type KeyDate
} from "@/lib/academic-calendar-days"
import {
  addDays,
  parseUtcDate,
  semesterSpan,
  toIsoDate
} from "@/lib/academic-calendar-events"
import { formatRangeInYear } from "@/lib/calendar-format"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"

import {
  BAND,
  Semesters,
  Swatch,
  useSemesterBlocks,
  type CalendarProps
} from "./calendar-semesters"

const DateLine = ({ date, onBand }: { date: KeyDate; onBand?: boolean }) => (
  <li className="flex items-start gap-2">
    <span className="flex h-5 items-center">
      <Swatch category={date.category} />
    </span>
    <span className="min-w-0 text-sm">
      <span className="font-medium">{date.name}</span>
      <span className={cn(!onBand && "text-muted-foreground")}>
        {" · "}
        {formatRangeInYear(date.start, date.end)}
        {date.detail && ` · ${date.detail}`}
      </span>
    </span>
  </li>
)

/** One row per week, with what happens that week written on the row. */
const CalendarWeeks = ({ calendars }: CalendarProps) => {
  const { blocks, today } = useSemesterBlocks(calendars)
  return (
    <Semesters blocks={blocks}>
      {({ sem, dates }) => {
        const span = semesterSpan(sem)
        const own = dates.filter(
          (d) => d.category !== "recess" && d.category !== "exams"
        )
        const outside = (title: string, items: KeyDate[]) =>
          items.length > 0 && (
            <li className="grid gap-x-4 gap-y-1 px-3 py-2 sm:grid-cols-[13rem_minmax(0,1fr)]">
              <span className="text-muted-foreground text-sm">{title}</span>
              <ul className="space-y-1">
                {items.map((d) => (
                  <DateLine key={d.start + d.name} date={d} />
                ))}
              </ul>
            </li>
          )
        return (
          <ol className={cn(cardVariants(), "space-y-0.5 p-2")}>
            {outside(
              "Before the semester",
              own.filter((d) => span && d.end < span.start)
            )}
            {semesterWeeks(sem).map((week) => {
              const monday = parseUtcDate(week.monday)
              const friday = toIsoDate(addDays(monday, 4))
              const sunday = toIsoDate(addDays(monday, 6))
              const current = !!today && mondayOf(today) === week.monday
              const items = own.filter(
                (d) => d.start <= sunday && d.end >= week.monday
              )
              return (
                <li
                  key={week.monday}
                  aria-current={current ? "date" : undefined}
                  className={cn(
                    "grid items-start gap-x-4 gap-y-1 rounded-lg px-3 py-2 sm:grid-cols-[13rem_minmax(0,1fr)]",
                    BAND[week.kind],
                    current && "outline-foreground outline-2"
                  )}>
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">
                      {week.kind === "teaching"
                        ? `Week ${week.short}`
                        : week.kind === "recess"
                          ? "Recess"
                          : "Exams"}
                    </span>
                    <span
                      className={cn(
                        "tabular-nums",
                        week.kind === "teaching" && "text-muted-foreground"
                      )}>
                      {formatRangeInYear(week.monday, friday)}
                    </span>
                  </span>
                  {items.length > 0 && (
                    <ul className="space-y-1">
                      {items.map((d) => (
                        <DateLine
                          key={d.start + d.name}
                          date={d}
                          onBand={week.kind !== "teaching"}
                        />
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
            {outside(
              "After the semester",
              // The last week's row runs to its Sunday.
              own.filter((d) => span && mondayOf(d.start) > mondayOf(span.end))
            )}
          </ol>
        )
      }}
    </Semesters>
  )
}

export default CalendarWeeks

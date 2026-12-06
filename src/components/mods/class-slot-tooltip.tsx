import { Fragment, type ReactNode } from "react"

import { formatRemarks } from "@/lib/format"
import { COURSE_TYPE, DAY_MAP, TRUN_DAY_MAP } from "@/lib/module-constants"
import { hhmmToMinutes } from "@/lib/parse-time"
import { cn } from "@/lib/utils"
import {
  VACANCY_TONE_DOT_CLASS,
  vacancyDescription,
  vacancyTone
} from "@/lib/vacancy/format"
import { fillLabel } from "@/lib/vacancy/history"
import type { VacancyCounts } from "@/lib/vacancy/parse"

interface Props {
  /** The index this class belongs to, e.g. "10310". */
  indexKey: string
  /**
   * Every raw session behind the slot. NTU lists a class once per set of weeks
   * (an odd-week lab in one room, an even-week one in another), so a slot can
   * hide more than one venue and remark.
   */
  sessions: Index[]
  /** [vacancies, waitlist length], when NTU lists the index. */
  counts?: VacancyCounts
}

type DetailsProps = Props & {
  /** How long the index took to fill, in ms. */
  fillMs?: number
}

/**
 * "50 min", "2 hr", "1 hr 50 min", from the time range, since `duration` rounds
 * up to half-hour units (a 1130-1220 tutorial stores 2, one hour).
 */
const durationOf = ({ time, duration }: Index) => {
  const [start, end] = time.split("-").map(Number)
  const minutes =
    end > start ? hhmmToMinutes(end) - hhmmToMinutes(start) : duration * 30
  if (!(minutes > 0)) return ""
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours && `${hours} hr`, rest && `${rest} min`]
    .filter(Boolean)
    .join(" ")
}

/**
 * FormatRemarks shortens a week list to "Odd Weeks" or "Even Weeks", which
 * hides the weeks themselves, so the raw list follows in brackets. Its other
 * rewrites ("Teaching Wk10" -> "Wk10") only drop the word, not the content.
 */
const weeksText = (remarks: string) => {
  const formatted = formatRemarks(remarks).trim()
  return /^(Odd|Even) Weeks$/.test(formatted) && formatted !== remarks.trim()
    ? `${formatted} (${remarks.trim()})`
    : formatted
}

/** Every tooltip here is the same width, so they read as one set. */
export const TOOLTIP_WIDTH = "w-64"

/** A fixed label column, so values line up across tooltips too. */
export const TOOLTIP_LIST =
  "grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2 gap-y-0.5"

/** A label/value pair; labels use the secondary opacity of `info-tip`. */
export const Row = ({
  label,
  children
}: {
  label: string
  children: ReactNode
}) => (
  <>
    <dt className="opacity-80">{label}</dt>
    {/* Long notes and venues wrap rather than widen the tooltip. */}
    <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
  </>
)

/** The vacancy dot: red full, yellow almost full, green otherwise. */
export const VacancyDot = ({ counts }: { counts: VacancyCounts }) => (
  <span
    aria-hidden
    className={cn(
      "size-1.5 shrink-0 rounded-full",
      VACANCY_TONE_DOT_CLASS[vacancyTone(counts)]
    )}
  />
)

const Vacancies = ({ counts }: { counts: VacancyCounts }) => (
  <span className="flex items-center gap-1.5">
    <VacancyDot counts={counts} />
    {vacancyDescription(counts)}
  </span>
)

/**
 * The details the timetable grid shows for a class, without the module code:
 * the index, then one labelled list of vacancies, type, group, day, time, venue
 * and weeks. Sessions that differ only in venue or weeks (NTU lists an odd-week
 * and an even-week room separately) list each venue with its weeks.
 */
export const ClassSlotTooltip = ({ indexKey, sessions, counts }: Props) => {
  const first = sessions[0]
  if (!first) return null

  const day = DAY_MAP[first.day as keyof typeof DAY_MAP]
  const duration = durationOf(first)
  // One entry per distinct venue and weeks.
  const variants = [
    ...new Map(
      sessions.map(({ venue, remarks }) => {
        const weeks = weeksText(remarks)
        return [`${venue}\n${weeks}`, { venue, weeks }] as const
      })
    ).values()
  ]
  const shared = variants.length === 1 ? variants[0] : undefined

  return (
    <div className={cn(TOOLTIP_WIDTH, "space-y-1 text-xs")}>
      <p className="font-semibold">Index {indexKey}</p>
      <dl className={TOOLTIP_LIST}>
        {counts && (
          <Row label="Vacancies">
            <Vacancies counts={counts} />
          </Row>
        )}
        {first.type && (
          <Row label="Type">{COURSE_TYPE[first.type] ?? first.type}</Row>
        )}
        {first.group && <Row label="Group">{first.group}</Row>}
        {day && <Row label="Day">{day}</Row>}
        {first.time && (
          <Row label="Time">
            {first.time}
            {duration && ` (${duration})`}
          </Row>
        )}
        {shared ? (
          <>
            {shared.venue && <Row label="Venue">{shared.venue}</Row>}
            {shared.weeks && <Row label="Weeks">{shared.weeks}</Row>}
          </>
        ) : (
          <Row label="Venue">
            {variants.map((variant, i) => (
              <span key={i} className="block">
                {[variant.venue, variant.weeks].filter(Boolean).join(", ")}
              </span>
            ))}
          </Row>
        )}
      </dl>
    </div>
  )
}

/**
 * A whole index at a glance: its vacancies and how long it took to fill, then
 * each of its classes as one short line.
 */
export const IndexDetailsTooltip = ({
  indexKey,
  sessions,
  counts,
  fillMs
}: DetailsProps) => {
  const hasNumbers = Boolean(counts) || fillMs !== undefined

  return (
    <div className={cn(TOOLTIP_WIDTH, "space-y-1.5 text-xs")}>
      <p className="font-semibold">Index {indexKey}</p>
      {hasNumbers && (
        <dl className={TOOLTIP_LIST}>
          {counts && (
            <>
              <Row label="Vacancies">
                <Vacancies counts={counts} />
              </Row>
              {/* A full index's vacancies line already names the waitlist. */}
              {counts[0] > 0 && <Row label="Waiting">{counts[1]}</Row>}
            </>
          )}
          {fillMs !== undefined && (
            <Row label="Filled">{fillLabel(fillMs)}</Row>
          )}
        </dl>
      )}
      {sessions.length > 0 && (
        // Type, then day and time, then venue with its weeks below, in
        // fixed columns so every class lines up.
        <div className="grid grid-cols-[2rem_5.75rem_1fr] gap-x-2 gap-y-1">
          {sessions.map((session, i) => {
            const day = TRUN_DAY_MAP[session.day as keyof typeof TRUN_DAY_MAP]
            const weeks = weeksText(session.remarks)
            return (
              <Fragment key={i}>
                <span className="font-medium">{session.type}</span>
                <span className="whitespace-nowrap">
                  {day} {session.time}
                </span>
                <span>
                  {session.venue}
                  {weeks && <span className="block opacity-80">{weeks}</span>}
                </span>
              </Fragment>
            )
          })}
        </div>
      )}
    </div>
  )
}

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
  /** [places left, waitlist length], when NTU lists the index. */
  counts?: VacancyCounts
}

interface DetailsProps {
  /** The index whose classes are being shown, e.g. "10310". */
  indexKey: string
  /** Every session of the index, including its shared lectures. */
  sessions: Index[]
  /** [places left, waitlist length], when NTU lists the index. */
  counts?: VacancyCounts
  /** How long the index took to fill, in ms. */
  fillMs?: number
}

/** "50 min", "2 hr", "1 hr 50 min". */
const minutesLabel = (minutes: number) => {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`
}

/**
 * The slot's real length from its time range, since `duration` rounds up to
 * half-hour units (a 1130-1220 tutorial stores 2, one hour). Falls back to the
 * units when the range cannot be read.
 */
const durationOf = (session: Index) => {
  const [start, end] = session.time.split("-").map((value) => Number(value))
  if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
    const minutes = hhmmToMinutes(end) - hhmmToMinutes(start)
    if (minutes > 0) return minutesLabel(minutes)
  }
  const minutes = session.duration * 30
  return minutes > 0 ? minutesLabel(minutes) : ""
}

/**
 * FormatRemarks shortens a week list to "Odd Weeks" or "Even Weeks", which
 * hides the weeks themselves, so the raw list follows in brackets. Its other
 * rewrites ("Teaching Wk10" -> "Wk10") only drop the word, not the content.
 */
const weeksText = (remarks: string) => {
  const formatted = formatRemarks(remarks).trim()
  if (!formatted) return ""
  if (
    (formatted === "Odd Weeks" || formatted === "Even Weeks") &&
    formatted !== remarks.trim()
  ) {
    return `${formatted} (${remarks.trim()})`
  }
  return formatted
}

/** Every tooltip here is the same width, so they read as one set. */
export const TOOLTIP_WIDTH = "w-64"

/** A fixed label column, so values line up across tooltips too. */
export const TOOLTIP_LIST = "grid grid-cols-[3.5rem_1fr] gap-x-2 gap-y-0.5"

/**
 * One label/value pair in a `<dl>`. The tooltip is an inverted surface, so the
 * label is plain text at the secondary opacity the site's other tooltips use,
 * not `text-muted-foreground`.
 */
export const Row = ({
  label,
  children
}: {
  label: string
  children: ReactNode
}) => (
  <>
    <dt className="opacity-80">{label}</dt>
    <dd>{children}</dd>
  </>
)

/** The vacancy dot, the same one the grid cell shows, beside its text. */
const Places = ({ counts }: { counts: VacancyCounts }) => (
  <span className="flex items-center gap-1.5">
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        VACANCY_TONE_DOT_CLASS[vacancyTone(counts)]
      )}
    />
    {vacancyDescription(counts)}
  </span>
)

/**
 * The details the timetable grid shows for a class, without the module code:
 * the index, then one labelled list of places left, type, group, day, time,
 * venue and weeks. Sessions that differ only in venue or weeks (NTU lists an
 * odd-week and an even-week room separately) list each venue with its weeks.
 */
export const ClassSlotTooltip = ({ indexKey, sessions, counts }: Props) => {
  const first = sessions[0]
  if (!first) return null

  const day = DAY_MAP[first.day as keyof typeof DAY_MAP]
  const duration = durationOf(first)
  const variants = sessions
    .map((session) => ({
      venue: session.venue,
      weeks: weeksText(session.remarks)
    }))
    .filter(
      (variant, i, all) =>
        all.findIndex(
          (other) =>
            other.venue === variant.venue && other.weeks === variant.weeks
        ) === i
    )
  const shared = variants.length === 1 ? variants[0] : undefined

  return (
    <div className={cn(TOOLTIP_WIDTH, "space-y-1 text-xs")}>
      <p className="font-semibold">Index {indexKey}</p>
      <dl className={TOOLTIP_LIST}>
        {counts && (
          <Row label="Places">
            <Places counts={counts} />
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
 * A whole index at a glance: its places left and how long it took to fill, then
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
              <Row label="Places">
                <Places counts={counts} />
              </Row>
              <Row label="Waiting">{counts[1]}</Row>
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

import type { ReactNode } from "react"

import { formatRemarks } from "@/lib/format"
import { getIndexTypeStyle } from "@/lib/get-index-type-style"
import { COURSE_TYPE, DAY_MAP } from "@/lib/module-constants"
import { hhmmToMinutes } from "@/lib/parse-time"
import { cn } from "@/lib/utils"
import {
  VACANCY_TONE_CLASS,
  vacancyLabel,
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

/** One label/value pair in a `<dl>`; labels muted, values in the text colour. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <>
    <dt className="text-muted-foreground">{label}</dt>
    <dd>{children}</dd>
  </>
)

/**
 * The details the timetable grid shows for a class, without the module code:
 * index and type in the type's colour, then a labelled list of the type's full
 * name, group, day, time, duration, venue and weeks. Sessions that differ only
 * in venue or weeks (NTU lists an odd-week and an even-week room separately)
 * each get their own block, since the shared fields are shown once.
 */
export const ClassSlotTooltip = ({ indexKey, sessions }: Props) => {
  const first = sessions[0]
  if (!first) return null

  const style = getIndexTypeStyle(first.type)
  const day = DAY_MAP[first.day as keyof typeof DAY_MAP]
  const duration = durationOf(first)
  const variants = sessions
    .map((session) => ({
      venue: session.venue,
      remarks: session.remarks
    }))
    .filter(
      (variant, i, all) =>
        all.findIndex(
          (other) =>
            other.venue === variant.venue && other.remarks === variant.remarks
        ) === i
    )
  const shared = variants.length === 1 ? variants[0] : undefined

  return (
    <div className="max-w-72 space-y-1.5 text-xs">
      <p className={cn("font-semibold", style.text)}>
        {indexKey} {first.type}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        {first.type && (
          <Row label="Type">{COURSE_TYPE[first.type] ?? first.type}</Row>
        )}
        {first.group && <Row label="Group">{first.group}</Row>}
        {day && <Row label="Day">{day}</Row>}
        {first.time && <Row label="Time">{first.time}</Row>}
        {duration && <Row label="Duration">{duration}</Row>}
        {shared?.venue && <Row label="Venue">{shared.venue}</Row>}
        {shared && weeksText(shared.remarks) && (
          <Row label="Weeks">{weeksText(shared.remarks)}</Row>
        )}
      </dl>
      {!shared &&
        variants.map((variant, i) => (
          <dl
            key={i}
            className={cn(
              "grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5",
              i > 0 && "border-border border-t pt-1.5"
            )}>
            {variant.venue && <Row label="Venue">{variant.venue}</Row>}
            {weeksText(variant.remarks) && (
              <Row label="Weeks">{weeksText(variant.remarks)}</Row>
            )}
          </dl>
        ))}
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
  const tone = counts ? vacancyTone(counts) : undefined
  const hasNumbers = Boolean(counts) || fillMs !== undefined

  return (
    <div className="max-w-72 space-y-1.5 text-xs">
      <p className="font-semibold">{indexKey}</p>
      {hasNumbers && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
          {counts && (
            <>
              <dt className="text-muted-foreground">Places left</dt>
              <dd
                className={cn(
                  tone === "full" && "font-medium",
                  tone && VACANCY_TONE_CLASS[tone]
                )}>
                {vacancyLabel(counts)}
              </dd>
              <dt className="text-muted-foreground">Waiting</dt>
              <dd>{counts[1]}</dd>
            </>
          )}
          {fillMs !== undefined && (
            <>
              <dt className="text-muted-foreground">Filled</dt>
              <dd>{fillLabel(fillMs)}</dd>
            </>
          )}
        </dl>
      )}
      {sessions.length > 0 && (
        <ul className="border-border divide-border divide-y border-t">
          {sessions.map((session, i) => {
            const style = getIndexTypeStyle(session.type)
            const day = DAY_MAP[session.day as keyof typeof DAY_MAP]
            const weeks = weeksText(session.remarks)
            return (
              <li
                key={i}
                className="flex flex-wrap items-baseline gap-x-1.5 py-1">
                <span className={cn("w-8 shrink-0 font-medium", style.text)}>
                  {session.type}
                </span>
                <span className="whitespace-nowrap">
                  {day} {session.time}
                </span>
                {session.venue && (
                  <span className="text-muted-foreground">{session.venue}</span>
                )}
                {weeks && (
                  <span className="text-muted-foreground">{weeks}</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

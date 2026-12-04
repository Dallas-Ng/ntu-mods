import { formatRemarks } from "@/lib/format"
import { getIndexTypeStyle } from "@/lib/get-index-type-style"
import { TRUN_DAY_MAP } from "@/lib/module-constants"
import { cn } from "@/lib/utils"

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

/**
 * The details the timetable grid shows for a class, without the module code:
 * index and type in the type's colour, then the group, the day and time, and
 * one line per raw session for the venue and weeks.
 */
export const ClassSlotTooltip = ({ indexKey, sessions }: Props) => {
  const first = sessions[0]
  if (!first) return null

  const style = getIndexTypeStyle(first.type)
  const day = TRUN_DAY_MAP[first.day as keyof typeof TRUN_DAY_MAP]

  return (
    <div className="space-y-1">
      <p className={cn("font-semibold", style.text)}>
        {indexKey} {first.type}
      </p>
      {first.group && <p>{first.group}</p>}
      {(day || first.time) && (
        <p>
          {day} {first.time}
        </p>
      )}
      <ul className="text-muted-foreground space-y-0.5">
        {sessions.map((s, i) => (
          <li key={i}>
            {s.venue}
            {s.remarks && ` ${formatRemarks(s.remarks).trim()}`}
          </li>
        ))}
      </ul>
    </div>
  )
}

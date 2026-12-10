import { useEffect, type RefObject } from "react"

import { TABLE_SETTINGS } from "@/config/table-settings"
import { STARS_TIMESLOTS } from "@/lib/module-constants"

import { TimetableTableThead } from "./thead"

export const TimeSlotItem = ({ startTime }: { startTime: number }) => (
  <th scope="row" className="text-foreground relative">
    <span className="bg-card absolute top-[-8px] left-0 w-full px-1 text-center">
      {startTime}
    </span>

    <div className={TABLE_SETTINGS.TIMESLOT_CLASS} />
  </th>
)

/** LocalStorage: path@window width → how tall the grid last drew there. */
export const GRID_HEIGHTS_KEY = "timetable-heights"
export const gridHeightSlot = () =>
  `${location.pathname.replace(/\/$/, "")}@${window.innerWidth}`

/**
 * Remembers how tall the grid that replaces the loader drew, at this path and
 * window width. On the next visit TimetableGridHeight.astro hands it to the
 * loader before first paint, so a saved plan's taller grid does not push the
 * page down when its classes load.
 */
export const useRememberGridHeight = (
  ref: RefObject<HTMLElement | null>,
  /** The grid is showing, so `ref` is attached. */
  shown: boolean
) => {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let timer: number | undefined
    const save = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        try {
          const heights = JSON.parse(
            localStorage.getItem(GRID_HEIGHTS_KEY) || "{}"
          ) as Record<string, number>
          const slot = gridHeightSlot()
          const height = Math.round(el.offsetHeight)
          if (!height || heights[slot] === height) return
          delete heights[slot]
          heights[slot] = height
          // The newest few widths are enough; drop the rest.
          const kept = Object.entries(heights).slice(-6)
          localStorage.setItem(
            GRID_HEIGHTS_KEY,
            JSON.stringify(Object.fromEntries(kept))
          )
        } catch {
          // Storage blocked or full: the loader keeps its own height.
        }
      }, 500)
    }
    const observer = new ResizeObserver(save)
    observer.observe(el)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [ref, shown])
}

export const TimetableTableLoader = () => (
  // Same table, same days and rows as an empty plan renders (9:30 to 18:00), so
  // nothing moves when the real grid replaces it; it only pulses meanwhile. A
  // saved plan draws taller: --timetable-h (set before paint from the height
  // the grid last drew at) stretches the rows to match. Unset, the declaration
  // is invalid and the table keeps its own height.
  <table
    aria-hidden
    style={{ height: "var(--timetable-h)" }}
    className="w-full table-fixed animate-pulse text-[0.6rem] motion-reduce:animate-none lg:text-xs">
    <TimetableTableThead
      days={5}
      maxDayColumns={{ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }}
    />

    <tbody>
      {STARS_TIMESLOTS.slice(3, 21).map((x, i) => (
        <tr key={i}>
          <TimeSlotItem startTime={x.start} />

          {Array.from({ length: 5 }, (_, i) => (
            <td key={i} />
          ))}
        </tr>
      ))}
    </tbody>
  </table>
)

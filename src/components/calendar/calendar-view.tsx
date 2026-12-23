import { useEffect, useState } from "react"

import { track } from "@/lib/analytics"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import CalendarMonths from "./calendar-months"
import type { CalendarProps } from "./calendar-semesters"
import CalendarWeeks from "./calendar-weeks"

const STORAGE_KEY = "calendar-view"

/** The calendar by month or by week; the choice is kept for the next visit. */
const CalendarView = ({ calendars }: CalendarProps) => {
  const [view, setView] = useState("month")
  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "week") setView("week")
    } catch {
      // Storage is blocked: start on months.
    }
  }, [])

  return (
    <Tabs
      value={view}
      onValueChange={(next) => {
        setView(next)
        track("academic_calendar_view_changed", { view: next })
        try {
          localStorage.setItem(STORAGE_KEY, next)
        } catch {
          // Storage is blocked: the choice lasts until the page closes.
        }
      }}
      className="gap-4">
      <TabsList aria-label="Calendar view" className="self-end">
        <TabsTrigger value="month" className="px-4">
          Month
        </TabsTrigger>
        <TabsTrigger value="week" className="px-4">
          Week
        </TabsTrigger>
      </TabsList>
      <TabsContent value="month">
        <CalendarMonths calendars={calendars} />
      </TabsContent>
      <TabsContent value="week">
        <CalendarWeeks calendars={calendars} />
      </TabsContent>
    </Tabs>
  )
}

export default CalendarView

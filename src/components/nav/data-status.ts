"use client"

import { useEffect, useState } from "react"

import { getAllAcademicYearCalendars } from "@/lib/academic-calendar"
import { calendarStatus } from "@/lib/academic-calendar-events"
import { formatDayMonth } from "@/lib/calendar-format"
import { fetchCachedJson } from "@/lib/data-cache"
import { formatUpdatedRelative } from "@/lib/freshness"
import { parseSemesterCode, termNameShort } from "@/lib/semesters"
import { singaporeToday } from "@/lib/singapore-time"

/** Public/data/api/status.json, written by scripts/build-static-data.mts. */
export interface DataStatus {
  year: string
  semester: string
  modules: number
  indexes: number
  exams: { year: string; semester: string; count: number }[]
  /** When the course data last changed (YYYY-MM-DD), if the build knew. */
  updated?: string
  /** This semester's modules per type, keyed like MODULE_CATEGORY. */
  categories: Record<string, number>
}

// One request per page load, shared by every menu that shows a number. A
// failed request is forgotten so the next open tries again.
let statusPromise: Promise<DataStatus> | null = null

export const loadDataStatus = () =>
  (statusPromise ??= fetchCachedJson<DataStatus>("/data/api/status.json").then(
    (status) => {
      if (!status) throw new Error("status.json empty")
      return status
    }
  )).catch((error) => {
    statusPromise = null
    throw error
  })

/**
 * The status once loaded, null before then or on failure. Only mount it where
 * the numbers are on screen: menus mount their content on open, so the file is
 * fetched the first time one is looked at.
 */
export function useDataStatus() {
  const [status, setStatus] = useState<DataStatus | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    loadDataStatus()
      .then((s) => live && setStatus(s))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])
  return { status, failed }
}

export const formatCount = (value: number) => value.toLocaleString("en-US")

const semesterShortFor = (code: string) => {
  const parsed = parseSemesterCode(code)
  return termNameShort(parsed?.semester ?? code)
}

/**
 * Where `today` falls in NTU's published calendar, as one line: "Teaching week
 * 5", "Recess week", "S1 exams", "S2 starts 11 Jan". Null when no calendar
 * covers it. Same source as /calendar (calendarStatus).
 */
export const semesterWeekLabel = (today: string): string | null => {
  const status = calendarStatus(getAllAcademicYearCalendars(), today)
  switch (status.kind) {
    case "teaching":
      return `Teaching week ${status.week}`
    case "recess":
      return "Recess week"
    case "exams":
      return `${semesterShortFor(status.semester)} exams`
    case "between":
      return status.next
        ? `${semesterShortFor(status.next.semester)} starts ${formatDayMonth(status.next.start)}`
        : null
  }
}

/**
 * Where the semester is today ("Teaching week 5"), set after mount so the
 * server render and the first client render agree.
 */
export function useSemesterWeek() {
  const [week, setWeek] = useState<string | null>(null)
  useEffect(() => setWeek(semesterWeekLabel(singaporeToday())), [])
  return week
}

/**
 * "Updated today", "Updated yesterday" or "Updated 3 days ago" for a YYYY-MM-DD
 * date, counted in Singapore calendar days. Set after mount, like
 * useSemesterWeek.
 */
export function useUpdatedLabel(isoDate: string | undefined) {
  const [label, setLabel] = useState<string | null>(null)
  useEffect(() => {
    if (!isoDate) return setLabel(null)
    setLabel(formatUpdatedRelative(isoDate, singaporeToday()))
  }, [isoDate])
  return label
}

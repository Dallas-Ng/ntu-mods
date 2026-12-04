"use client"

import { useEffect, useState } from "react"

import { reportError } from "@/lib/analytics"
import type { VacancyFeed } from "@/lib/vacancy/feed"

let pending: Promise<VacancyFeed | null> | null = null

/** One request per page load; the route is cached at the edge for a minute. */
export function fetchVacancies(): Promise<VacancyFeed | null> {
  pending ??= fetch("/api/vacancies")
    .then((res) => {
      if (!res.ok) throw new Error(`vacancies ${res.status}`)
      return res.json() as Promise<VacancyFeed>
    })
    .catch((e) => {
      reportError("vacancies_fetch", e)
      // Forget the failure, so the next component that asks tries again.
      pending = null
      return null
    })
  return pending
}

/**
 * One course's vacancies, or null when there are none to show: still loading,
 * the feed is for another semester, or NTU does not list the course. `semester`
 * is "2026_2".
 */
export function useCourseVacancies(
  moduleKey: string,
  semester: string,
  enabled = true
) {
  const [feed, setFeed] = useState<VacancyFeed | null>(null)

  useEffect(() => {
    if (!enabled) return
    let live = true
    fetchVacancies().then((f) => live && setFeed(f))
    return () => {
      live = false
    }
  }, [enabled])

  if (!feed || feed.semester !== semester) return null
  return feed.courses[moduleKey] ?? null
}

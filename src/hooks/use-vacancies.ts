"use client"

import { useEffect, useSyncExternalStore } from "react"

import { reportError } from "@/lib/analytics"
import type { VacancyFeed } from "@/lib/vacancy/feed"

let pending: Promise<VacancyFeed | null> | null = null
/**
 * The settled feed, shared by every component, so a grid of cells holds one
 * copy.
 */
let loaded: VacancyFeed | null = null
const listeners = new Set<() => void>()

/** One request per page load; the route is cached at the edge for a minute. */
export function fetchVacancies(): Promise<VacancyFeed | null> {
  pending ??= fetch("/api/vacancies")
    .then((res) => {
      if (!res.ok) throw new Error(`vacancies ${res.status}`)
      return res.json() as Promise<VacancyFeed>
    })
    .then((feed) => {
      loaded = feed
      for (const listener of listeners) listener()
      return feed
    })
    .catch((e) => {
      // Forget the failure, so the next component that asks tries again.
      pending = null
      reportError("vacancies_fetch", e)
      return null
    })
  return pending
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const getSnapshot = () => loaded
const getServerSnapshot = () => null

/**
 * One course's vacancies, or null when there are none to show: still loading,
 * the feed is for another semester, or NTU does not list the course. `semester`
 * is "2026_2". Every caller reads the same store, so a component that mounts
 * after the feed has loaded renders with it straight away, and the feed's
 * arrival is one render per subscriber rather than an effect and a state copy
 * each.
 */
export function useCourseVacancies(
  moduleKey: string,
  semester: string,
  enabled = true
) {
  const feed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  useEffect(() => {
    if (enabled) void fetchVacancies()
  }, [enabled])

  if (!enabled || !feed || feed.semester !== semester) return null
  return feed.courses[moduleKey] ?? null
}

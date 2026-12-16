"use client"

import { useEffect, useSyncExternalStore } from "react"

import { reportError } from "@/lib/analytics"
import type { VacancyFeed } from "@/lib/vacancy/feed"

let pending: Promise<VacancyFeed | null> | null = null
let inFlight = false
/**
 * The settled feed, shared by every component, so a grid of cells holds one
 * copy.
 */
let loaded: VacancyFeed | null = null
let lastFetchedAt = 0
let subscribers = 0
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

const isHidden = () => typeof document !== "undefined" && document.hidden

/**
 * When the sweep is off, or the first request failed, still check hourly: the
 * edge serves the feed from cache, and a tab left open then notices
 * registration starting or the feed recovering.
 */
const FALLBACK_INTERVAL_MINUTES = 60

const intervalOf = (feed: VacancyFeed | null) => {
  const minutes = feed?.intervalMinutes ?? 0
  return (minutes > 0 ? minutes : FALLBACK_INTERVAL_MINUTES) * 60_000
}

const clearTimer = () => {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

const schedule = () => {
  clearTimer()
  if (subscribers === 0 || isHidden()) return
  const intervalMs = intervalOf(loaded)
  if (intervalMs === 0) return
  const delay = Math.max(0, lastFetchedAt + intervalMs - Date.now())
  timer = setTimeout(() => {
    timer = null
    if (subscribers === 0 || isHidden() || inFlight) return
    void startFetch()
  }, delay)
}

const onVisibilityChange = () => {
  if (typeof document === "undefined") return
  if (document.hidden) {
    clearTimer()
    return
  }
  if (subscribers === 0) return
  if (pending === null && !inFlight) {
    void startFetch()
    return
  }
  const intervalMs = intervalOf(loaded)
  if (intervalMs === 0) return
  if (Date.now() - lastFetchedAt >= intervalMs) {
    if (!inFlight) void startFetch()
  } else {
    schedule()
  }
}

const retain = () => {
  subscribers += 1
  if (subscribers === 1 && typeof document !== "undefined")
    document.addEventListener("visibilitychange", onVisibilityChange)
  if (loaded !== null) schedule()
}

const release = () => {
  subscribers = Math.max(0, subscribers - 1)
  if (subscribers > 0) return
  clearTimer()
  if (typeof document !== "undefined")
    document.removeEventListener("visibilitychange", onVisibilityChange)
}

/** One request per page load; the route is cached at the edge for a minute. */
function startFetch(): Promise<VacancyFeed | null> {
  if (inFlight) return pending!
  inFlight = true
  lastFetchedAt = Date.now()
  const request = fetch("/api/vacancies")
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
    .finally(() => {
      inFlight = false
      schedule()
    })
  pending = request
  return request
}

export function fetchVacancies(): Promise<VacancyFeed | null> {
  return pending ?? startFetch()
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
 * each. While any subscriber is mounted, the feed refetches on its
 * `intervalMinutes` cadence, paused while the tab is hidden.
 */
export function useCourseVacancies(
  moduleKey: string,
  semester: string,
  enabled = true
) {
  const feed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  useEffect(() => {
    if (!enabled) return
    retain()
    if (!isHidden()) void fetchVacancies()
    return release
  }, [enabled])

  if (!enabled || !feed || feed.semester !== semester) return null
  return feed.courses[moduleKey] ?? null
}

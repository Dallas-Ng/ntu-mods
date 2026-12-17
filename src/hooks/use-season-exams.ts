"use client"

import { useEffect, useState } from "react"

import { reportError } from "@/lib/analytics"
import { fetchCachedJson } from "@/lib/data-cache"

export type SeasonExams = Record<string, Exam>

const cache = new Map<string, SeasonExams>()
const pending = new Map<string, Promise<SeasonExams>>()
const listeners = new Map<string, Set<(data: SeasonExams) => void>>()

function publish(key: string, data: SeasonExams) {
  cache.set(key, data)
  for (const listener of listeners.get(key) ?? []) listener(data)
}

export function fetchSeasonExams(
  year: string,
  semester: string
): Promise<SeasonExams> {
  const key = `${year}_${semester}`
  if (cache.has(key)) return Promise.resolve(cache.get(key)!)
  if (pending.has(key)) return pending.get(key)!

  // 404: this semester has no file yet. Empty, not an error.
  const promise = fetchCachedJson<SeasonExams>(`/data/api/exams/${key}.json`, {
    allow404: true,
    onUpdate: (fresh) => publish(key, fresh)
  })
    .then((stored) => {
      const data = stored ?? {}
      publish(key, data)
      pending.delete(key)
      return data
    })
    .catch((e) => {
      reportError("exams_fetch", e, { year, semester })
      pending.delete(key)
      return {} as SeasonExams
    })

  pending.set(key, promise)
  return promise
}

export function useSeasonExams(year: string, semester: string) {
  const key = `${year}_${semester}`
  const [exams, setExams] = useState<SeasonExams>(() => cache.get(key) ?? {})
  const [isLoading, setIsLoading] = useState(!cache.has(key))

  useEffect(() => {
    // A fresher copy from the background revalidation reaches this hook even
    // after its own fetch has resolved.
    const listener = (data: SeasonExams) => {
      setExams(data)
      setIsLoading(false)
    }
    const subscribers = listeners.get(key) ?? new Set()
    listeners.set(key, subscribers)
    subscribers.add(listener)

    if (cache.has(key)) {
      listener(cache.get(key)!)
    } else {
      setIsLoading(true)
      fetchSeasonExams(year, semester).then(listener)
    }

    return () => {
      subscribers.delete(listener)
      if (subscribers.size === 0) listeners.delete(key)
    }
  }, [key, year, semester])

  return { exams, isLoading }
}

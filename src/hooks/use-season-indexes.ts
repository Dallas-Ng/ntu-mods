"use client"

import { useEffect, useState } from "react"

import { reportError } from "@/lib/analytics"
import { fetchCachedJson } from "@/lib/data-cache"

export type SeasonIndexes = Record<string, Record<string, Index[]>>

const cache = new Map<string, SeasonIndexes>()
const pending = new Map<string, Promise<SeasonIndexes>>()
const listeners = new Map<string, Set<(data: SeasonIndexes) => void>>()

function publish(key: string, data: SeasonIndexes) {
  cache.set(key, data)
  for (const listener of listeners.get(key) ?? []) listener(data)
}

export function fetchSeasonIndexes(
  year: string,
  semester: string
): Promise<SeasonIndexes> {
  const key = `${year}_${semester}`
  if (cache.has(key)) return Promise.resolve(cache.get(key)!)
  if (pending.has(key)) return pending.get(key)!

  const promise = fetchCachedJson<SeasonIndexes>(
    `/data/api/indexes/${key}.json`,
    // 404: this semester has no file yet. Empty, not an error.
    { allow404: true, onUpdate: (fresh) => publish(key, fresh) }
  )
    .then((data) => {
      const indexes = data ?? ({} as SeasonIndexes)
      publish(key, indexes)
      pending.delete(key)
      return indexes
    })
    .catch((e) => {
      reportError("indexes_fetch", e, { year, semester })
      pending.delete(key)
      return {} as SeasonIndexes
    })

  pending.set(key, promise)
  return promise
}

export function useSeasonIndexes(
  year: string,
  semester: string,
  enabled = true
) {
  const key = `${year}_${semester}`
  const [indexes, setIndexes] = useState<SeasonIndexes>(
    () => cache.get(key) ?? {}
  )
  const [isLoading, setIsLoading] = useState(enabled && !cache.has(key))

  useEffect(() => {
    if (!enabled) return

    // A fresher copy from the background revalidation reaches this hook even
    // after its own fetch has resolved.
    const listener = (data: SeasonIndexes) => {
      setIndexes(data)
      setIsLoading(false)
    }
    const subscribers = listeners.get(key) ?? new Set()
    listeners.set(key, subscribers)
    subscribers.add(listener)

    if (cache.has(key)) {
      listener(cache.get(key)!)
    } else {
      setIsLoading(true)
      fetchSeasonIndexes(year, semester).then(listener)
    }

    return () => {
      subscribers.delete(listener)
      if (subscribers.size === 0) listeners.delete(key)
    }
  }, [key, year, semester, enabled])

  return { indexes, isLoading }
}

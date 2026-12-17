"use client"

import { useEffect, useState } from "react"

import { reportError } from "@/lib/analytics"
import { fetchCachedJson } from "@/lib/data-cache"

export type SeasonExams = Record<string, Exam>

const cache = new Map<string, SeasonExams>()
const pending = new Map<string, Promise<SeasonExams>>()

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
    onUpdate: (fresh) => cache.set(key, fresh)
  })
    .then((stored) => {
      const data = stored ?? {}
      cache.set(key, data)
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
    if (cache.has(key)) {
      setExams(cache.get(key)!)
      setIsLoading(false)
      return
    }
    setIsLoading(true)
    fetchSeasonExams(year, semester).then((data) => {
      setExams(data)
      setIsLoading(false)
    })
  }, [key, year, semester])

  return { exams, isLoading }
}

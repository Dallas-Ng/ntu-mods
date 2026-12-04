"use client"

import { useEffect, useState } from "react"

import { reportError } from "@/lib/analytics"

interface HistoryResponse {
  semester: string | null
  timeToFull: Record<string, number>
}

const pending = new Map<string, Promise<HistoryResponse | null>>()

/** One request per module per page load; the route is cached for five minutes. */
function fetchHistory(code: string): Promise<HistoryResponse | null> {
  let request = pending.get(code)
  if (!request) {
    request = fetch(`/api/vacancy-history?code=${encodeURIComponent(code)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`vacancy history ${res.status}`)
        return res.json() as Promise<HistoryResponse>
      })
      .catch((e) => {
        reportError("vacancy_history_fetch", e)
        // Forget the failure, so the next component that asks tries again.
        pending.delete(code)
        return null
      })
    pending.set(code, request)
  }
  return request
}

/**
 * How long each index took to fill, keyed by index, or null when there is
 * nothing to show: still loading, or the history is for another semester.
 * `semester` is "2026_2".
 */
export function useVacancyHistory(code: string, semester: string) {
  const [history, setHistory] = useState<HistoryResponse | null>(null)

  useEffect(() => {
    let live = true
    fetchHistory(code).then((h) => live && setHistory(h))
    return () => {
      live = false
    }
  }, [code])

  if (!history || history.semester !== semester) return null
  return history.timeToFull
}

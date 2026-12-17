"use client"

import { useEffect, useState } from "react"

import { reportError } from "@/lib/analytics"
import { fetchCachedJson } from "@/lib/data-cache"
import { CODE_QUERY_RE } from "@/lib/module-search"
import { latestSemester, latestYear } from "@/lib/semesters"

export type SearchIndex = Record<string, [string, string]>

let cache: SearchIndex | null = null
let pending: Promise<SearchIndex> | null = null

/**
 * True when a term needs descriptions: not a code, and longer than the three
 * characters below which `searchModules` reads titles only. Uses
 * `module-search`'s code test, not `filter-modules`', which matches words too.
 */
export function needsSearchIndex(term: string): boolean {
  const trimmed = term.trim()
  if (CODE_QUERY_RE.test(trimmed)) return false
  return trimmed.replace(/\s+/g, "").length > 3
}

export function fetchSearchIndex(): Promise<SearchIndex> {
  if (cache) return Promise.resolve(cache)
  if (pending) return pending

  const semester = `${latestYear}_${latestSemester}`
  pending = fetchCachedJson<{ modules?: SearchIndex }>(
    `/data/api/search/${semester}.json`,
    {
      onUpdate: (fresh) => {
        cache = fresh.modules ?? {}
      }
    }
  )
    .then((data) => {
      cache = data?.modules ?? {}
      pending = null
      return cache
    })
    .catch((e) => {
      // Search still works over titles and codes, so an empty index is a
      // usable fallback rather than an error state. Do not cache it: the next
      // term retries.
      reportError("search_index_fetch", e, { semester })
      pending = null
      return {} as SearchIndex
    })
  return pending
}

/**
 * Descriptions for the newest semester, fetched the first time a word (not a
 * code) is searched and shared by every caller after that. `undefined` until
 * the file has loaded.
 */
export function useSearchIndex(term: string): SearchIndex | undefined {
  const needed = needsSearchIndex(term)
  const [descriptions, setDescriptions] = useState<SearchIndex | undefined>(
    () => (needed && cache ? cache : undefined)
  )

  useEffect(() => {
    if (!needed) return
    if (cache) {
      setDescriptions(cache)
      return
    }
    let cancelled = false
    fetchSearchIndex().then((data) => {
      if (!cancelled) setDescriptions(data)
    })
    return () => {
      cancelled = true
    }
  }, [needed])

  return descriptions
}

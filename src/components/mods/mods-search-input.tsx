"use client"

import { useEffect, useRef, useState } from "react"

import { track } from "@/lib/analytics"
import type { SearchMatch } from "@/lib/module-search"
import { cn } from "@/lib/utils"
import { useDebounce } from "@/hooks/use-debounce"
import { useModsSearchParams } from "@/hooks/use-mods-search-params"
import { SearchField } from "@/components/ui/search-field"

export function useFocusOnSlash(
  inputRef: React.RefObject<HTMLInputElement | null>
) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey) return
      const active = document.activeElement
      if (
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement
      )
        return
      e.preventDefault()
      inputRef.current?.focus()
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [inputRef])
}

const ModsSearchInput = ({
  paramsValue,
  resultCount,
  matchedBy,
  resultsReady
}: {
  paramsValue: string
  /** Results for the term the URL currently holds. */
  resultCount: number
  /** How most of those results matched, or "none". */
  matchedBy: SearchMatch | "none"
  /** False while the modules or the description index are still loading. */
  resultsReady: boolean
}) => {
  const { value, setValue } = useModsSearchParams(paramsValue, "searchTerm")
  const [currSearchTerm, setCurrSearchTerm] = useState<string>(paramsValue)
  const dbSearchTerm = useDebounce(currSearchTerm, 300)
  const trackedSearchTerm = useDebounce(currSearchTerm, 1000)
  const inputRef = useRef<HTMLInputElement>(null)
  const trackedTerm = useRef<string | null>(null)

  useEffect(() => {
    setValue(dbSearchTerm)
  }, [dbSearchTerm, setValue])

  // One event per tracked term (1000ms pause), once its results are known:
  // `value` is the URL term, so waiting for it to equal the tracked term means
  // the count and match type belong to what was typed. Tracking uses its own
  // slower debounce so the URL/UI search stays at 300ms.
  useEffect(() => {
    if (!trackedSearchTerm) {
      trackedTerm.current = null
      return
    }
    if (value !== trackedSearchTerm || !resultsReady) return
    if (trackedTerm.current === trackedSearchTerm) return
    trackedTerm.current = trackedSearchTerm
    track("mod_searched", {
      search_term: trackedSearchTerm,
      result_count: resultCount,
      matched_by: matchedBy
    })
  }, [trackedSearchTerm, value, resultsReady, resultCount, matchedBy])

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setCurrSearchTerm(paramsValue)
    }
  }, [paramsValue])

  useFocusOnSlash(inputRef)

  return (
    <SearchField
      ref={inputRef}
      wrapperClassName="min-w-0 flex-1"
      className={cn(value.length > 0 && "ring-ring rounded-md ring-1")}
      name="searchTerm"
      autoComplete="off"
      aria-label="Search modules"
      placeholder="Search by code, title or topic…"
      value={currSearchTerm}
      onChange={(e) => setCurrSearchTerm(e.target.value)}
    />
  )
}

export default ModsSearchInput

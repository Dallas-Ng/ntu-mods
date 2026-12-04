"use client"

import { useEffect, useRef, useState } from "react"
import { Search } from "lucide-react"

import { track } from "@/lib/analytics"
import type { SearchMatch } from "@/lib/module-search"
import { cn } from "@/lib/utils"
import { useDebounce } from "@/hooks/use-debounce"
import { useModsSearchParams } from "@/hooks/use-mods-search-params"

import { Input } from "../ui/input"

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
  const inputRef = useRef<HTMLInputElement>(null)
  const trackedTerm = useRef<string | null>(null)

  useEffect(() => {
    setValue(dbSearchTerm)
  }, [dbSearchTerm, setValue])

  // One event per debounced term, once its results are known: `value` is the
  // URL term, so waiting for it to equal the debounced term means the count and
  // match type belong to what was typed.
  useEffect(() => {
    if (!dbSearchTerm) {
      trackedTerm.current = null
      return
    }
    if (value !== dbSearchTerm || !resultsReady) return
    if (trackedTerm.current === dbSearchTerm) return
    trackedTerm.current = dbSearchTerm
    track("mod_searched", {
      search_term: dbSearchTerm,
      result_count: resultCount,
      matched_by: matchedBy
    })
  }, [dbSearchTerm, value, resultsReady, resultCount, matchedBy])

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setCurrSearchTerm(paramsValue)
    }
  }, [paramsValue])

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
  }, [])

  return (
    <div className="relative min-w-0 flex-1">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        ref={inputRef}
        className={cn(
          "pl-9",
          value.length > 0 && "ring-ring rounded-md ring-1"
        )}
        type="search"
        name="searchTerm"
        autoComplete="off"
        aria-label="Search modules"
        placeholder="Search by code, title or topic…"
        value={currSearchTerm}
        onChange={(e) => setCurrSearchTerm(e.target.value)}
      />
    </div>
  )
}

export default ModsSearchInput

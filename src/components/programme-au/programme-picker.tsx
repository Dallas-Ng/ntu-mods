"use client"

import { useId, useMemo, useState } from "react"
import { Check, ChevronDown, X } from "lucide-react"

import {
  CATEGORY_SHORT_LABELS,
  formatProgrammeDisplayName,
  getProgrammeAuCohort,
  getProgrammeById,
  searchProgrammes
} from "@/lib/programme-au"
import type { ProgrammeAuEntry, ProgrammeCategory } from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover"
import { fmtAu } from "./au-shared"

const MAX_VISIBLE = 50

interface ProgrammePickerProps {
  cohort: string
  value: string
  onChange: (id: string) => void
  onClear?: () => void
  categoryFilter?: ProgrammeCategory | "all"
  label?: string
  ariaLabel?: string
  placeholder?: string
  formatMeta?: (entry: ProgrammeAuEntry) => string
  className?: string
}

export function ProgrammePicker({
  cohort,
  value,
  onChange,
  onClear,
  categoryFilter = "all",
  label,
  ariaLabel,
  placeholder = "Select a programme",
  formatMeta,
  className
}: ProgrammePickerProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")

  const programmes = useMemo(
    () => getProgrammeAuCohort(cohort).programmes,
    [cohort]
  )
  const results = useMemo(
    () =>
      searchProgrammes(programmes, query, {
        category: categoryFilter
      }),
    [programmes, query, categoryFilter]
  )
  const visible = useMemo(() => results.slice(0, MAX_VISIBLE), [results])
  const selected = value ? getProgrammeById(value, cohort) : undefined

  const choose = (nextId: string) => {
    onChange(nextId)
    setOpen(false)
    setQuery("")
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
      )}
      <div className="relative">
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next)
            if (!next) setQuery("")
          }}>
          <PopoverTrigger asChild>
            <Button
              id={id}
              type="button"
              variant="outline"
              aria-expanded={open}
              aria-label={label ? undefined : (ariaLabel ?? placeholder)}
              className="bg-background h-auto min-h-9 w-full justify-between gap-2 py-1.5">
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-left",
                  !selected && "text-muted-foreground",
                  selected && onClear && "pr-7"
                )}>
                {selected ? formatProgrammeDisplayName(selected) : placeholder}
              </span>
              <ChevronDown className="text-muted-foreground size-4 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-[var(--radix-popover-trigger-width)] min-w-[min(22rem,calc(100vw-2rem))] p-0">
            <Command shouldFilter={false} loop>
              <CommandInput
                placeholder="Search programmes..."
                value={query}
                onValueChange={setQuery}
              />
              <CommandList className="max-h-80">
                {visible.length === 0 ? (
                  <CommandEmpty>No programmes match.</CommandEmpty>
                ) : (
                  <>
                    {visible.map((entry) => (
                      <CommandItem
                        key={entry.id}
                        value={entry.id}
                        onSelect={() => choose(entry.id)}
                        className="items-start gap-2">
                        <Check
                          className={cn(
                            "mt-0.5 size-4 shrink-0",
                            entry.id === value
                              ? "text-primary opacity-100"
                              : "opacity-0"
                          )}
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-medium">{entry.name}</p>
                          {entry.group && (
                            <p className="text-muted-foreground text-xs">
                              {entry.group}
                            </p>
                          )}
                          <p className="text-muted-foreground text-xs">
                            {CATEGORY_SHORT_LABELS[entry.category]}
                          </p>
                        </div>
                        <span className="text-muted-foreground shrink-0 pt-0.5 text-xs tabular-nums">
                          {formatMeta
                            ? formatMeta(entry)
                            : `${fmtAu(entry.totals.total.au)} AU`}
                        </span>
                      </CommandItem>
                    ))}
                    {results.length > MAX_VISIBLE && (
                      <p className="text-muted-foreground border-t px-3 py-2 text-center text-xs">
                        Showing {MAX_VISIBLE} of {results.length} matches. Type
                        to narrow.
                      </p>
                    )}
                  </>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {selected && onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear programme"
            className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:ring-ring/50 absolute top-1/2 right-8 -translate-y-1/2 rounded-sm p-1 transition-colors outline-none focus-visible:ring-[3px]">
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  )
}

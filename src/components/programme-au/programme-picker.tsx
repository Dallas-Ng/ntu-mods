"use client"

import { useId, useMemo, useState } from "react"
import { Check, ChevronDown } from "lucide-react"

import {
  CATEGORY_SHORT_LABELS,
  formatProgrammeDisplayName,
  getProgrammeAuCohort,
  getProgrammeById,
  searchProgrammes
} from "@/lib/programme-au"
import type { ProgrammeCategory } from "@/lib/programme-au"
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

interface ProgrammePickerProps {
  cohort: string
  value: string
  onChange: (id: string) => void
  categoryFilter?: ProgrammeCategory | "all"
  label?: string
  placeholder?: string
  className?: string
}

export function ProgrammePicker({
  cohort,
  value,
  onChange,
  categoryFilter = "all",
  label,
  placeholder = "Select a programme",
  className
}: ProgrammePickerProps) {
  const id = useId()
  const listId = useId()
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
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            className="bg-background h-auto min-h-9 w-full justify-between gap-2 py-1.5">
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-left",
                !selected && "text-muted-foreground"
              )}>
              {selected ? formatProgrammeDisplayName(selected) : placeholder}
            </span>
            <ChevronDown className="text-muted-foreground size-4 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(30rem,calc(100vw-2rem))] p-0">
          <Command shouldFilter={false} loop>
            <CommandInput
              placeholder="Search programmes..."
              value={query}
              onValueChange={setQuery}
            />
            <CommandList id={listId} className="max-h-80">
              {results.length === 0 ? (
                <CommandEmpty>No programmes match.</CommandEmpty>
              ) : (
                results.map((entry) => (
                  <CommandItem
                    key={entry.id}
                    value={entry.id}
                    onSelect={() => choose(entry.id)}
                    className="items-start gap-2">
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
                    <div className="flex shrink-0 items-center gap-2 pt-0.5">
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {fmtAu(entry.totals.total.au)} AU
                      </span>
                      {entry.id === value && (
                        <Check className="text-primary size-4 shrink-0" />
                      )}
                    </div>
                  </CommandItem>
                ))
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  )
}

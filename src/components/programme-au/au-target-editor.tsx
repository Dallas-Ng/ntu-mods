"use client"

import { useState } from "react"

import type { AuTargets } from "@/lib/au-targets"
import { editAuTargets, parseAuInput } from "@/lib/au-targets"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fmtAu } from "./au-shared"

const BUCKET_FIELDS = [
  { key: "core", label: "Core" },
  { key: "majorPe", label: "Major PE" },
  { key: "icc", label: "ICC" },
  { key: "bde", label: "BDE" }
] as const

const TOTAL_FIELD = [{ key: "total", label: "Total" }] as const

/** Inline form for changing the required AUs the progress bars count towards. */
export function AuTargetEditor({
  targets,
  totalOnly = false,
  onSave,
  onCancel,
  onReset
}: {
  targets: AuTargets
  /** Official transcripts have no buckets, so only the total can be compared. */
  totalOnly?: boolean
  onSave: (next: AuTargets) => void
  onCancel: () => void
  /** Drops the student's edits. Omitted when there are none. */
  onReset?: () => void
}) {
  const fields = totalOnly ? TOTAL_FIELD : BUCKET_FIELDS
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map(({ key }) => [key, String(targets[key])]))
  )

  const changes: Partial<AuTargets> = {}
  let valid = true
  for (const { key } of fields) {
    const value = parseAuInput(values[key])
    if (value === undefined) valid = false
    else changes[key] = value
  }
  const next = valid ? editAuTargets(targets, changes) : undefined

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (next) onSave(next)
      }}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {fields.map(({ key, label }, index) => (
          <div key={key} className="space-y-1.5">
            <label htmlFor={`au-target-${key}`} className="text-sm font-medium">
              {label}
            </label>
            <Input
              id={`au-target-${key}`}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.5"
              autoFocus={index === 0}
              value={values[key]}
              aria-invalid={parseAuInput(values[key]) === undefined}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, [key]: event.target.value }))
              }
              className="bg-background"
            />
          </div>
        ))}
      </div>
      <p
        className="text-muted-foreground text-xs tabular-nums"
        aria-live="polite">
        {next
          ? `Total required: ${fmtAu(next.total)} AU`
          : "Enter an AU for every field."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!next}>
          Save
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        {onReset && (
          <Button type="button" size="sm" variant="ghost" onClick={onReset}>
            Undo my edits
          </Button>
        )}
      </div>
    </form>
  )
}

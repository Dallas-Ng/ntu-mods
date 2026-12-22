// Session-scoped cache for a parsed transcript PDF (Degree Audit or official
// transcript), shared by the AU progress, CGPA planner and FGO optimiser tools.
// Everything stays in the browser tab and clears when the tab closes.

import { isAuTargets, type AuTargets } from "@/lib/au-targets"
import type { ParsedTranscript } from "@/lib/fgo"

export const TRANSCRIPT_SESSION_KEY = "ntumods:transcript-session"

export interface SessionTranscript {
  fileName: string
  parsed: ParsedTranscript
  /** Required AUs the student typed in for this PDF. */
  editedAu?: AuTargets
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null
    return window.sessionStorage
  } catch {
    return null
  }
}

const VALID_MOD_STATUSES = new Set(["graded", "fgo", "other"])

function isValidMod(value: unknown): boolean {
  if (!value || typeof value !== "object") return false
  const m = value as Record<string, unknown>
  return (
    typeof m.id === "string" &&
    typeof m.code === "string" &&
    typeof m.term === "string" &&
    typeof m.grade === "string" &&
    typeof m.au === "number" &&
    Number.isFinite(m.au) &&
    m.au >= 0 &&
    typeof m.gp === "number" &&
    Number.isFinite(m.gp) &&
    typeof m.status === "string" &&
    VALID_MOD_STATUSES.has(m.status) &&
    typeof m.locked === "boolean"
  )
}

function isSessionTranscript(value: unknown): value is SessionTranscript {
  if (!value || typeof value !== "object") return false
  const candidate = value as Record<string, unknown>
  if (typeof candidate.fileName !== "string" || !candidate.fileName) {
    return false
  }
  const parsed = candidate.parsed
  if (!parsed || typeof parsed !== "object") return false
  const transcript = parsed as Record<string, unknown>
  if (!Array.isArray(transcript.mods) || !transcript.mods.every(isValidMod)) {
    return false
  }
  if (
    transcript.requiredAu !== undefined &&
    !isAuTargets(transcript.requiredAu)
  )
    return false
  if (candidate.editedAu !== undefined && !isAuTargets(candidate.editedAu))
    return false
  if (
    transcript.statedCgpa !== null &&
    typeof transcript.statedCgpa !== "number"
  ) {
    return false
  }
  return (
    transcript.format === undefined ||
    transcript.format === "transcript" ||
    transcript.format === "degree_audit"
  )
}

export function readSessionTranscript(): SessionTranscript | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(TRANSCRIPT_SESSION_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isSessionTranscript(parsed)) return null
    return {
      fileName: parsed.fileName,
      parsed: parsed.parsed,
      ...(parsed.editedAu ? { editedAu: parsed.editedAu } : {})
    }
  } catch {
    return null
  }
}

export function saveSessionTranscript(
  fileName: string,
  parsed: ParsedTranscript,
  editedAu?: AuTargets
): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(
      TRANSCRIPT_SESSION_KEY,
      JSON.stringify({ fileName, parsed, editedAu } satisfies SessionTranscript)
    )
  } catch {
    return
  }
}

export function clearSessionTranscript(): void {
  const store = storage()
  if (!store) return
  try {
    store.removeItem(TRANSCRIPT_SESSION_KEY)
  } catch {
    return
  }
}

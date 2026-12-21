// Session-scoped cache for a parsed transcript PDF (Degree Audit or official
// transcript), shared by the AU progress, CGPA planner and FGO optimiser tools.
// Everything stays in the browser tab and clears when the tab closes.

import type { ParsedTranscript } from "@/lib/fgo"

export const TRANSCRIPT_SESSION_KEY = "ntumods:transcript-session"

export interface SessionTranscript {
  fileName: string
  parsed: ParsedTranscript
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null
    return window.sessionStorage
  } catch {
    return null
  }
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
  if (!Array.isArray(transcript.mods)) return false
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
    return { fileName: parsed.fileName, parsed: parsed.parsed }
  } catch {
    return null
  }
}

export function saveSessionTranscript(
  fileName: string,
  parsed: ParsedTranscript
): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(
      TRANSCRIPT_SESSION_KEY,
      JSON.stringify({ fileName, parsed } satisfies SessionTranscript)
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

// Lightweight storage helpers for the user's saved programme selection.
// Kept separate from `programme-au.ts` so routes like `/timetable` and `/share`
// can read the saved selection without bundling the full programme AU JSON.

export const PROGRAMME_AU_STORAGE_KEY = "ntumods:programme-au"
export const PROGRAMME_AU_CHANGE_EVENT = "ntumods:programme-au-change"

export interface ProgrammeAuSelection {
  cohort: string
  id: string
  noPhysics?: boolean
  name?: string
  totalAu?: number
  durationYears?: number
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null
    return localStorage
  } catch {
    return null
  }
}

export function readSavedProgrammeSelection(): ProgrammeAuSelection | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(PROGRAMME_AU_STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return null
    const candidate = parsed as Record<string, unknown>
    if (
      typeof candidate.cohort !== "string" ||
      !candidate.cohort ||
      typeof candidate.id !== "string" ||
      !candidate.id
    ) {
      return null
    }
    return {
      cohort: candidate.cohort,
      id: candidate.id,
      ...(typeof candidate.noPhysics === "boolean"
        ? { noPhysics: candidate.noPhysics }
        : {}),
      ...(typeof candidate.name === "string" && candidate.name
        ? { name: candidate.name }
        : {}),
      ...(typeof candidate.totalAu === "number" &&
      Number.isFinite(candidate.totalAu) &&
      candidate.totalAu >= 0
        ? { totalAu: candidate.totalAu }
        : {}),
      ...(typeof candidate.durationYears === "number" &&
      Number.isFinite(candidate.durationYears) &&
      candidate.durationYears > 0
        ? { durationYears: candidate.durationYears }
        : {})
    }
  } catch {
    return null
  }
}

export function saveProgrammeSelection(sel: ProgrammeAuSelection | null): void {
  const store = storage()
  if (!store) return
  try {
    if (sel === null) store.removeItem(PROGRAMME_AU_STORAGE_KEY)
    else store.setItem(PROGRAMME_AU_STORAGE_KEY, JSON.stringify(sel))
  } catch {
    return
  }
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(PROGRAMME_AU_CHANGE_EVENT, { detail: sel })
      )
    }
  } catch {
    // Non-DOM environments still persist the selection above.
  }
}

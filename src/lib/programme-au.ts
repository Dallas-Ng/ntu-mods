// Typed access to NTU's programme AU requirements, plus helpers shared by the
// browser widgets (search, Degree Audit matching, saved selection).
//
// Uses bundled JSON imports and Vite's `import.meta.glob`, so the same module
// works under Astro SSR / Cloudflare Workers and in the browser without
// `node:fs`.

import COHORTS_JSON from "@/data/api/programme-au/cohorts.json"

export type ProgrammeCategory =
  | "single-major"
  | "second-major"
  | "double-major"
  | "cn-yang"
  | "double-degree"
  | "integrated"
  | "usp"
  | "taisp"
  | "ngl"

export interface AuValue {
  au: number
  noPhysicsAu?: number
  overlapAu?: number
}

export interface ProgrammeAuBuckets {
  core?: AuValue
  majorPe?: AuValue
  iccCommonCore?: AuValue
  iccProfessional?: AuValue
  iccCareServeLearn?: AuValue
  bde?: AuValue
  uspCore?: AuValue
  uspPe?: AuValue
  taispCore?: AuValue
  taispMpe?: AuValue
  nglCore?: AuValue
  total: AuValue
}

export interface ProgrammeAuYear extends ProgrammeAuBuckets {
  year: number
}

export interface ProgrammeAuFlags {
  hasPhysicsOption?: boolean
  hasOverlap?: boolean
  hasPi?: boolean
  hasPa?: boolean
  isWSDeg?: boolean
  isAccelerated?: boolean
  isTbc?: boolean
}

export interface ProgrammeAuEntry {
  id: string
  name: string
  group?: string
  category: ProgrammeCategory
  categoryLabel: string
  subCategory?: string
  durationYears: number
  flags: ProgrammeAuFlags
  years: ProgrammeAuYear[]
  totals: ProgrammeAuBuckets
  page: number
}

export interface ProgrammeAuCohortMeta {
  cohort: string
  academicYear: string
  label: string
  updatedOn: string
  sourceUrl: string
  programmeCount: number
  tbcCount: number
}

export interface ProgrammeAuCohortFile {
  cohort: string
  academicYear: string
  label: string
  updatedOn: string
  sourceUrl: string
  footnotes: string[]
  programmes: ProgrammeAuEntry[]
}

export interface ProgrammeAuSelection {
  cohort: string
  id: string
  noPhysics?: boolean
}

export interface BucketSummary {
  core: number
  majorPe: number
  icc: number
  bde: number
  scholar: number
  total: number
  overlap: number
}

export const PROGRAMME_AU_STORAGE_KEY = "ntumods:programme-au"
export const PROGRAMME_AU_CHANGE_EVENT = "ntumods:programme-au-change"
export const MINOR_AU_REQUIREMENT = 15

export const CATEGORY_SHORT_LABELS: Record<ProgrammeCategory, string> = {
  "single-major": "Single Major",
  "second-major": "Second Major",
  "double-major": "Double Major",
  "cn-yang": "CN Yang",
  "double-degree": "Double Degree",
  integrated: "Integrated",
  usp: "USP",
  taisp: "TAISP",
  ngl: "NGL"
}

const COHORTS = COHORTS_JSON as ProgrammeAuCohortMeta[]

const COHORT_FILES = import.meta.glob<ProgrammeAuCohortFile>(
  "../data/api/programme-au/*.json",
  { eager: true, import: "default" }
)

const FILE_BY_COHORT = new Map<string, ProgrammeAuCohortFile>()
for (const [path, file] of Object.entries(COHORT_FILES)) {
  if (path.endsWith("/cohorts.json")) continue
  if (file && Array.isArray(file.programmes)) {
    FILE_BY_COHORT.set(file.cohort, file)
  }
}

/** Every published cohort, newest first. */
export function getProgrammeAuCohorts(): ProgrammeAuCohortMeta[] {
  return [...COHORTS].sort((a, b) => b.cohort.localeCompare(a.cohort))
}

export function getLatestProgrammeAuCohort(): ProgrammeAuCohortMeta {
  const [latest] = getProgrammeAuCohorts()
  if (!latest) throw new Error("No programme AU cohorts available")
  return latest
}

/** The requested cohort file, or the latest cohort when unknown. */
export function getProgrammeAuCohort(cohort?: string): ProgrammeAuCohortFile {
  const meta = cohort
    ? getProgrammeAuCohorts().find((c) => c.cohort === cohort)
    : undefined
  const chosen = meta?.cohort ?? getLatestProgrammeAuCohort().cohort
  const file =
    FILE_BY_COHORT.get(chosen) ??
    [...FILE_BY_COHORT.values()].sort((a, b) =>
      b.cohort.localeCompare(a.cohort)
    )[0]
  if (!file) throw new Error("No programme AU cohort files available")
  return file
}

export function getProgrammeById(
  id: string,
  cohort?: string
): ProgrammeAuEntry | undefined {
  return getProgrammeAuCohort(cohort).programmes.find((p) => p.id === id)
}

export function resolveAu(
  val: AuValue | undefined,
  opts?: { noPhysics?: boolean }
): number {
  if (!val) return 0
  if (opts?.noPhysics && typeof val.noPhysicsAu === "number") {
    return val.noPhysicsAu
  }
  return val.au ?? 0
}

export function computeBucketTargets(
  entry: ProgrammeAuEntry,
  opts?: { noPhysics?: boolean }
): BucketSummary {
  const t = entry.totals ?? { total: { au: 0 } }
  const sum = (...vals: (AuValue | undefined)[]) =>
    vals.reduce((total, val) => total + resolveAu(val, opts), 0)
  return {
    core: resolveAu(t.core, opts),
    majorPe: resolveAu(t.majorPe, opts),
    icc: sum(t.iccCommonCore, t.iccProfessional, t.iccCareServeLearn),
    bde: resolveAu(t.bde, opts),
    scholar: sum(t.uspCore, t.uspPe, t.taispCore, t.taispMpe, t.nglCore),
    total: resolveAu(t.total, opts),
    overlap: t.total?.overlapAu ?? 0
  }
}

export interface ProgrammeAuSearchFilters {
  category?: ProgrammeCategory | "all"
  track?: "all" | "wsdeg" | "accelerated" | "pi" | "pa"
  includeTbc?: boolean
}

function searchableText(entry: ProgrammeAuEntry): string {
  return [
    entry.id,
    entry.name,
    entry.group ?? "",
    entry.category,
    entry.categoryLabel
  ]
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

export function searchProgrammes(
  programmes: ProgrammeAuEntry[],
  query: string,
  filters: ProgrammeAuSearchFilters = {}
): ProgrammeAuEntry[] {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  return programmes.filter((entry) => {
    if (!filters.includeTbc && entry.flags?.isTbc) return false
    if (
      filters.category &&
      filters.category !== "all" &&
      entry.category !== filters.category
    ) {
      return false
    }
    if (filters.track && filters.track !== "all") {
      const flags = entry.flags ?? {}
      const matchesTrack =
        (filters.track === "wsdeg" && flags.isWSDeg) ||
        (filters.track === "accelerated" && flags.isAccelerated) ||
        (filters.track === "pi" && flags.hasPi) ||
        (filters.track === "pa" && flags.hasPa)
      if (!matchesTrack) return false
    }
    if (terms.length === 0) return true
    const haystack = searchableText(entry)
    return terms.every((term) => haystack.includes(term))
  })
}

export function formatProgrammeDisplayName(entry: ProgrammeAuEntry): string {
  const group = entry.group?.trim()
  if (!group) return entry.name
  if (entry.name.toLowerCase().includes(group.toLowerCase())) return entry.name
  return `${group} · ${entry.name}`
}

const MATCH_STOPWORDS = new Set([
  "A",
  "AN",
  "AND",
  "AT",
  "BY",
  "FOR",
  "FROM",
  "IN",
  "OF",
  "ON",
  "OR",
  "PROGRAMME",
  "PROGRAMMES",
  "PROGRAM",
  "THE",
  "TO",
  "WITH"
])

function matchTokens(text: string): string[] {
  return text
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token && !MATCH_STOPWORDS.has(token))
}

function preferredMatchCategory(raw: string): ProgrammeCategory {
  const upper = raw.toUpperCase()
  if (/\bUSP\b|UNIVERSITY\s+SCHOLARS/.test(upper)) return "usp"
  if (/\bTAISP\b|TURING\s+AI/.test(upper)) return "taisp"
  if (/\bNGL\b|GLOBAL\s+LEADERS/.test(upper)) return "ngl"
  if (/\bCN[\s-]*YANG\b|\bCNYANG\b/.test(upper)) return "cn-yang"
  if (/DOUBLE[\s-]*DEGREE/.test(upper)) return "double-degree"
  if (/DOUBLE[\s-]+MAJOR/.test(upper)) return "double-major"
  if (/SECOND[\s-]+MAJOR/.test(upper)) return "second-major"
  if (/INTEGRATED|RENAISSANCE/.test(upper)) return "integrated"
  return "single-major"
}

/**
 * Match a Degree Audit's programme string to a programme entry using normalised
 * token overlap. Defaults to Single Major entries unless the string names a
 * second/double major, double degree, USP, CN Yang, TAISP or NGL programme.
 */
export function matchProgrammeFromDegreeAudit(
  programmes: ProgrammeAuEntry[],
  rawProgramme: string
): ProgrammeAuEntry | undefined {
  const raw = rawProgramme?.trim()
  if (!raw) return undefined
  const rawTokens = matchTokens(raw)
  if (rawTokens.length === 0) return undefined
  const rawTokenSet = new Set(rawTokens)
  const rawNorm = rawTokens.join(" ")
  const preferred = preferredMatchCategory(raw)
  const upper = raw.toUpperCase()
  const wantsPi = /\bPI\b|PROFESSIONAL\s+INTERNSHIP/.test(upper)
  const wantsPa = /\bPA\b|PROFESSIONAL\s+ATTACHMENT/.test(upper)
  const wantsWsdeg = /\bWSDEG\b|WORK[\s-]*STUDY/.test(upper)
  const wantsAccel = /\bACCELERATED\b/.test(upper)

  let best: ProgrammeAuEntry | undefined
  let bestScore = -Infinity

  for (const entry of programmes) {
    const weights = new Map<string, number>()
    const add = (text: string, weight: number) => {
      for (const token of matchTokens(text)) {
        weights.set(token, Math.max(weights.get(token) ?? 0, weight))
      }
    }
    add(entry.name, 1)
    if (entry.group) add(entry.group, 0.65)
    add(entry.categoryLabel, 0.25)

    let matched = 0
    for (const token of rawTokens) if (weights.has(token)) matched++
    if (matched === 0) continue

    let totalWeight = 0
    let matchedWeight = 0
    for (const [token, weight] of weights) {
      totalWeight += weight
      if (rawTokenSet.has(token)) matchedWeight += weight
    }
    const coverage = matched / rawTokens.length
    const precision = totalWeight > 0 ? matchedWeight / totalWeight : 0
    let score = coverage * 100 + precision * 20

    const nameTokens = matchTokens(entry.name)
    const nameNorm = nameTokens.join(" ")
    if (nameNorm === rawNorm) score += 25
    else if (
      nameNorm &&
      rawNorm &&
      (nameNorm.includes(rawNorm) || rawNorm.includes(nameNorm))
    ) {
      score += 15
    }
    if (entry.category === preferred) score += 45
    for (const token of nameTokens) {
      if (!rawTokenSet.has(token)) score -= 2
    }
    if (entry.flags?.isTbc) score -= 25
    if (wantsPi && entry.flags?.hasPi) score += 8
    if (wantsPa && entry.flags?.hasPa) score += 8
    if (wantsWsdeg && entry.flags?.isWSDeg) score += 8
    if (wantsAccel && entry.flags?.isAccelerated) score += 8

    if (score > bestScore) {
      bestScore = score
      best = entry
    }
  }

  return best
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

// Typed access to NTU's programme AU requirements, plus helpers shared by the
// browser widgets (search, Degree Audit matching, saved selection).
//
// Uses bundled JSON imports and Vite's `import.meta.glob`, so the same module
// works under Astro SSR / Cloudflare Workers and in the browser without
// `node:fs`.

import COHORTS_JSON from "@/data/api/programme-au/cohorts.json"
export {
  PROGRAMME_AU_CHANGE_EVENT,
  PROGRAMME_AU_STORAGE_KEY,
  readSavedProgrammeSelection,
  saveProgrammeSelection,
  type ProgrammeAuSelection
} from "./programme-au-storage"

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

export interface BucketSummary {
  core: number
  majorPe: number
  icc: number
  bde: number
  scholar: number
  total: number
  overlap: number
}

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

export const PROGRAMME_CATEGORIES = Object.keys(
  CATEGORY_SHORT_LABELS
) as ProgrammeCategory[]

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
  return `${group}: ${entry.name}`
}

const MATCH_STOPWORDS = new Set([
  "A",
  "AN",
  "AND",
  "AT",
  "BACHELOR",
  "BY",
  "DEGREE",
  "DOUBLE",
  "FOR",
  "FROM",
  "HONOURS",
  "HONS",
  "IN",
  "MAJOR",
  "OF",
  "ON",
  "OR",
  "PA",
  "PI",
  "PROGRAM",
  "PROGRAMME",
  "PROGRAMMES",
  "SINGLE",
  "THE",
  "TO",
  "WITH"
])

// Category prefixes/keywords that select a programme category rather than the
// subject name (e.g. "USP Computer Science" -> category "usp", subject
// "Computer Science").
const MATCH_CATEGORY_KEYWORDS = new Set([
  "CN",
  "CNYANG",
  "INTEGRATED",
  "NGL",
  "SECOND",
  "TAISP",
  "USP",
  "YANG"
])

const TRACK_PAREN_RE =
  /^(?:PI|PA|HONS|HONOURS|WSDEG|ACCELERATED|FULL[\s-]*TIME|PART[\s-]*TIME|GROUP\s+[A-Z0-9]+)$/i

function matchTokens(text: string): string[] {
  return text
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token && !MATCH_STOPWORDS.has(token))
}

function matchSubjectTokens(text: string): string[] {
  return matchTokens(text).filter(
    (token) => !MATCH_CATEGORY_KEYWORDS.has(token)
  )
}

const DOUBLE_BACHELOR_RE = /\bbachelor\s+of\b.*\bbachelor\s+of\b/i
const DOUBLE_BACHELOR_SPLIT_RE = /\band\s+(?=bachelor\s+of\b)/i
const SINGLE_BACHELOR_RE = /\bbachelor\s+of\b/i
const BACHELOR_IN_RE = /\bin\s+(.+)$/i
const SHORT_CODE_RE = /^[A-Z]{2,6}(?:-[A-Z0-9]{1,4})?$/
const TRAILING_CODE_PAREN_RE = /\s*\(([A-Z]{2,6}(?:-[A-Z0-9]{1,4})?)\)\s*$/

function stripTrailingProgrammeCodes(text: string): string {
  let current = text.trim()
  while (TRAILING_CODE_PAREN_RE.test(current)) {
    const next = current.replace(TRAILING_CODE_PAREN_RE, "").trim()
    if (!next || matchSubjectTokens(next).length === 0) break
    current = next
  }
  return current
}

function extractParenSubject(text: string): string | undefined {
  const parens = [...text.matchAll(/\(([^()]+)\)/g)]
  for (let i = parens.length - 1; i >= 0; i--) {
    const inner = parens[i][1].trim()
    if (!inner || TRACK_PAREN_RE.test(inner) || SHORT_CODE_RE.test(inner)) {
      continue
    }
    if (matchSubjectTokens(inner).length > 0) return inner
  }
  return undefined
}

function extractSubjectQuery(raw: string): string {
  if (DOUBLE_BACHELOR_RE.test(raw)) {
    const clauses = raw
      .split(DOUBLE_BACHELOR_SPLIT_RE)
      .map((clause) => clause.trim())
      .filter(Boolean)
    const parts = clauses
      .map((clause) => {
        const paren = extractParenSubject(clause)
        if (paren) return paren
        const inMatch = BACHELOR_IN_RE.exec(clause)
        if (inMatch && matchSubjectTokens(inMatch[1]).length > 0) {
          return stripTrailingProgrammeCodes(inMatch[1])
        }
        return stripTrailingProgrammeCodes(
          clause.replace(/^\s*bachelor\s+of\s+/i, "")
        )
      })
      .filter(Boolean)
    if (parts.length > 0) return parts.join(" ")
  }

  if (SINGLE_BACHELOR_RE.test(raw)) {
    const inMatch = BACHELOR_IN_RE.exec(raw)
    if (inMatch && matchSubjectTokens(inMatch[1]).length > 0) {
      return stripTrailingProgrammeCodes(inMatch[1])
    }
    // For degree titles like "BACHELOR OF ENGINEERING (COMPUTER SCIENCE)" or
    // "BACHELOR OF SCIENCE (EDUCATION)", prefer the parenthetical subject so
    // the generic faculty word doesn't cause a false match (e.g. Computer
    // Engineering instead of Computer Science).
    const paren = extractParenSubject(raw)
    if (paren) return paren
  }

  return stripTrailingProgrammeCodes(raw)
}

function preferredMatchCategory(raw: string): ProgrammeCategory | null {
  const upper = raw.toUpperCase()
  if (/\bUSP\b|UNIVERSITY\s+SCHOLARS/.test(upper)) return "usp"
  if (/\bTAISP\b|TURING\s+AI/.test(upper)) return "taisp"
  if (/\bNGL\b|GLOBAL\s+LEADERS/.test(upper)) return "ngl"
  if (/\bCN[\s-]*YANG\b|\bCNYANG\b/.test(upper)) return "cn-yang"
  if (/DOUBLE[\s-]*DEGREE/.test(upper) || DOUBLE_BACHELOR_RE.test(raw)) {
    return "double-degree"
  }
  if (/DOUBLE[\s-]+MAJOR/.test(upper)) return "double-major"
  if (/SECOND[\s-]+MAJOR/.test(upper)) return "second-major"
  if (/INTEGRATED|RENAISSANCE/.test(upper)) return "integrated"
  return null
}

const TRUNCATED_END_RE = /\b(?:and|or|with|in|of|for)\s*$|[&,/-]\s*$/i

function hasUnbalancedParens(text: string): boolean {
  let depth = 0
  for (const ch of text) {
    if (ch === "(") depth++
    else if (ch === ")") depth--
    if (depth < 0) return true
  }
  return depth !== 0
}

/**
 * Match a Degree Audit's programme string to a programme entry using normalised
 * subject-token overlap. Excludes "Individual Degree Requirements" sub-rows,
 * prefers parenthetical subjects in full degree titles, and returns `undefined`
 * on weak matches, truncated strings or ambiguous ties.
 */
export function matchProgrammeFromDegreeAudit(
  programmes: ProgrammeAuEntry[],
  rawProgramme: string
): ProgrammeAuEntry | undefined {
  const raw = rawProgramme?.trim()
  if (!raw || TRUNCATED_END_RE.test(raw) || hasUnbalancedParens(raw)) {
    return undefined
  }
  const subjectQuery = extractSubjectQuery(raw)
  if (!subjectQuery || TRUNCATED_END_RE.test(subjectQuery)) return undefined
  const rawTokens = [...new Set(matchSubjectTokens(subjectQuery))]
  if (rawTokens.length === 0) return undefined
  const rawTokenSet = new Set(rawTokens)
  const rawNorm = rawTokens.join(" ")
  const explicitCategory = preferredMatchCategory(raw)
  const preferred = explicitCategory ?? "single-major"
  const upper = raw.toUpperCase()
  const wantsPi = /\bPI\b|PROFESSIONAL\s+INTERNSHIP/.test(upper)
  const wantsPa = /\bPA\b|PROFESSIONAL\s+ATTACHMENT/.test(upper)
  const wantsWsdeg = /\bWSDEG\b|WORK[\s-]*STUDY/.test(upper)
  const wantsAccel = /\bACCELERATED\b/.test(upper)

  let best: ProgrammeAuEntry | undefined
  let bestScore = -Infinity
  let tied = false
  const fullRecallCategories = new Set<ProgrammeCategory>()

  for (const entry of programmes) {
    if (entry.group?.toLowerCase().includes("individual degree requirements")) {
      continue
    }

    const nameTokens = matchSubjectTokens(entry.name)
    const groupTokens = entry.group ? matchSubjectTokens(entry.group) : []
    const entryTokenSet = new Set([...nameTokens, ...groupTokens])
    if (entryTokenSet.size === 0) continue

    let matched = 0
    for (const token of rawTokens) if (entryTokenSet.has(token)) matched++
    if (matched === 0) continue

    const recall = matched / rawTokens.length
    if (recall === 1) fullRecallCategories.add(entry.category)
    const unionSize = new Set([...rawTokens, ...entryTokenSet]).size
    const jaccard = unionSize > 0 ? matched / unionSize : 0

    // Require strong recall and meaningful overlap so single-word queries like
    // "MEDICINE" don't falsely match "Chinese Medicine" (jaccard 0.5).
    const passesOverlap =
      recall >= 0.7 &&
      (jaccard > 0.5 ||
        (rawTokens.length >= 2 && recall === 1 && jaccard >= 0.5))
    if (!passesOverlap) continue

    let score = recall * 100 + jaccard * 40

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

    if (score > bestScore + 1e-9) {
      bestScore = score
      best = entry
      tied = false
    } else if (Math.abs(score - bestScore) <= 1e-9) {
      tied = true
    }
  }

  if (tied || !best) return undefined
  if (
    explicitCategory === null &&
    best.category !== "single-major" &&
    fullRecallCategories.size > 1
  ) {
    return undefined
  }
  return best
}

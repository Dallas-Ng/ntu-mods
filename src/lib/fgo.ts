// FGO optimiser: parse an NTU transcript's text lines and pick the set of
// modules to Flexible-Grade that maximises CGPA. Pure functions, no DOM, so it
// runs in the browser (transcripts never leave the device) and under vitest.

import { parseStatedAuTargets, type AuTargets } from "@/lib/au-targets"

export const FGO_CORE_SUBCAP = 12

const GRADE_POINTS: Record<string, number> = {
  "A+": 5,
  A: 5,
  "A-": 4.5,
  "B+": 4,
  B: 3.5,
  "B-": 3,
  "C+": 2.5,
  C: 2,
  "D+": 1.5,
  D: 1,
  F: 0
}

// FYP and work attachments cannot be FGO'd per NTU policy.
const LOCKED_NAME_RE =
  /FINAL YEAR PROJECT|HONOURS PROJECT|ATTACHMENT|INTERNSHIP/i

const TERM_RE = /^(\d{4}-\d{4})\s+(SEMESTER\s+\d|SPECIAL TERM(?:\s+\d)?)/i
// pdf.js merges a long name with the AU next to it ("SECURITY3.0"), so the gap
// between name and AU is optional.
// Some transcripts add a grade-points column after the grade ("3.0 B- 3.00"),
// so an optional trailing number is allowed.
const ROW_RE =
  /^\*?\s*([A-Z]{2,5}\d{1,4}[A-Z]?)\s+(?:(.*?)\s*)?(?<!\d)(\d{1,2}\.\d)\s+([A-Z][A-Za-z+-]*)(?:\s+\d{1,2}\.\d{1,2})?$/
const CGPA_RE = /Cumulative Grade Point Average\s*:\s*(\d\.\d+)/i
const TRANSCRIPT_PROGRAMME_RE = /^(?:Programme|Program|Degree)\s*:\s*(.+)$/i

// NTU Degree Audit (wish.wis.ntu.edu.sg/pls/webexe/dars_result_ro) printed to
// PDF from a browser. Uses "Academic Year YYYY ,Semester N" headers, integer
// AU, trailing Course Type / Course Group / FGO Opt-In columns, and vertically
// centred cells when long course titles wrap onto multiple lines.
const DA_TERM_RE =
  /^Academic\s+Year\s+(\d{4})\s*,?\s*(Semester\s+\d|Special\s+Term(?:\s+\d)?)\b/i
const DA_STOP_RE = /^Courses\s+Registered\b/i
const DA_FOOTER_RE =
  /^(?:Total\s+AU\s+Earned|Semester\s+GPA|CGPA|Exam\s+Status)\b/i
const DA_SEMESTER_CGPA_RE = /^CGPA\s+(\d\.\d+)\b/i
const DA_SUMMARY_CGPA_RE =
  /Cumulative\s+Grade\s+Point\s+Average\s*\(CGPA\)\s*:?\s*(\d\.\d+)/i
const DA_QUOTA_RE = /FGO\s+Quota\s*\(Total\s+AU\)\s*:\s*(\d{1,2})\b/i
const DA_EXERCISED_CORE_RE =
  /FGO\s+Exercised\s*\(ICC\/Core\/MPE[^)]*\)\s*:\s*(\d{1,2})\b/i
const DA_EXERCISED_BDE_RE = /FGO\s+Exercised\s*\(BDE\)\s*:\s*(\d{1,2})\b/i
const DA_IGNORE_RE =
  /^(?:\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b|https?:\/\/|.*wish\.wis\.ntu\.edu\.sg|.*\bDegree\s+Audit$|Page\s+\d+(?:\s+of\s+\d+)?$|\d+\s*\/\s*\d+$|Course\s+(?:Course\s+)?AU\s+Grade\b|(?:Course|AU|Grade|Type|Group|FGO|Opt-?In)(?:\s+(?:Course|AU|Grade|Type|Group|FGO|Opt-?In))*$)/i
const DA_CODE_START_RE = /^\*?\s*([A-Z]{2,5}\d{1,4}[A-Z]?)(?:\s+(.*))?$/
const DA_METRICS_TAIL_RE =
  /(?:^|\s)(\d{1,2}(?:\.\d)?)\s+(A\+|A-|A|B\+|B-|B|C\+|C|D\+|D|F|PASS|FAIL|P|S|U|EX|TC|IP|NR|DI|ABS|LOA|IC|I|W|AUD)\s+(C|P|BDE|UE|PE|MPE|CORE|ICC|GER-?PE|GER-?CORE|GER|MAJOR-?PE|2ND(?:\s+Spec-PE|-?(?:PE|MAJ|SPEC))?|SPEC-?PE|SP|MINOR|FC|CC|EL)(?:\s+(?!Yes\b|No\b)([A-Z0-9][A-Z0-9-]{0,11}))?(?:\s+(Yes|No))?$/i
const DA_BDE_TYPE_RE = /^(?:BDE|UE)$/i
const DA_HEADER_STOP_RE =
  /^(?:Examination\s+Results|AU\s+Requirements|Overseas\/Exchange\s+Programme|Courses\s+Registered)\b/i
const DA_PROGRAMME_RE =
  /^(?:Programme|Program)(?:\s*:\s*|\s+(?!\(|Requirements?\b|AU\b|Electives?\b|Summary\b))(.+)$/i
const DA_NEXT_HEADER_LABEL_RE =
  /^(?:Name|Sex|Matric(?:ulation)?|Programme|Program|Student\s+Type|Study\s+Year|Minimum\s+Period|Maximum\s+Period|Period\s+of\s+Candidature|Cumulative\s+Grade|Total\s+(?:\(Grade|AU)|Status|Admission\s+Year|Cohort|School|Degree|Legend|Overseas\/Exchange|Examination\s+Results|AU\s+Requirements|Courses\s+Registered)\b/i
const DA_RIGHT_COL_LABEL_RE =
  /\s+(?:Home\s+(?:Address|Tel)|Contact\s+Tel|Mobile\s+Tel|Tel(?:\s+No)?|Email\s+Address|Hall\s+Address|English\s+Proficiency|In-House\s+Practical|Internship\s+(?:Status|Programme|Organisation)|Project\s+Eligible|FGO\s+(?:Quota|Exercised)|Student\s+Type|Study\s+Year|Admission\s+Year|Academic\s+Year|Matric(?:ulation)?)\b.*$/i
const DA_TRAILING_CODE_CUT_RE =
  /^(.*?\((?!HONS\)|HONOURS\)|GROUP\s+[A-Z0-9]+\))[A-Z]{2,6}(?:-[A-Z0-9]{1,4})?\))(?:\s+.*)?$/
const DA_PII_RE = /\S+@\S+|\+\d|\b\d{6,}\b|\b\d{4}[-\s]\d{4}\b|#\d{1,3}-\d{1,4}/
const DA_ADMISSION_YEAR_RE =
  /\b(?:Admission\s+Year|Cohort(?:\s+Year)?)\s*[:#-]?\s*(?:AY\s*)?(20\d{2})\b/i
const TERM_ORDER_RE =
  /^(\d{4})-\d{4}\s+(SEMESTER\s+(\d)|SPECIAL TERM(?:\s+(\d))?)$/i

const WHITESPACE_RE = /\s+/g // e.g. "A  B" -> "  "
const UPPERCASE_RE = /\p{Lu}/gu // e.g. "Éb3" -> "Ab3"
const LOWERCASE_RE = /(?!\p{Lu})[\p{L}\p{M}]/gu // any other letter, including Chinese
const DIGIT_RE = /\p{N}/gu // e.g. "Ab3" -> "Ab9"
const REPEATED_CHAR_RE = /(.)\1+/g // e.g. "AAA" -> "AAA"

export type ModStatus =
  /** Letter grade that counts towards CGPA. */
  | "graded"
  /** Already Pass/No Record: uses quota, excluded from CGPA. */
  | "fgo"
  /** EX, TC, IP, etc.: ignored entirely. */
  | "other"

export type CourseGroup = "CORE" | "MPE" | "ICC" | "BDE" | "OTHER"

export interface Mod {
  id: string
  code: string
  name: string
  term: string
  au: number
  grade: string
  gp: number
  status: ModStatus
  locked: boolean
  /** Pre-detected as BDE/UE (e.g. from a Degree Audit PDF). */
  bde?: boolean
  /** Requirement bucket from a Degree Audit PDF. */
  courseGroup?: CourseGroup
}

export type ParsedMod = Mod

export type TranscriptFormat = "transcript" | "degree_audit"

export interface ParsedTranscript {
  mods: Mod[]
  statedCgpa: number | null
  format?: TranscriptFormat
  /** Programme FGO quota stated on the document (e.g. Degree Audit: 21 or 24). */
  fgoQuota?: number | null
  /** FGO AU exercised on the document beyond visible FGO rows (e.g. No Record). */
  extraFgoUsed?: ExtraUsage | null
  /** Programme name stated on a Degree Audit header. */
  programme?: string
  /** Required AUs stated in a Degree Audit's AU Requirements table. */
  requiredAu?: AuTargets
  /** Admission/cohort year from a Degree Audit, or its earliest term year. */
  admissionYear?: number
}

export function parseTranscriptLines(lines: string[]): ParsedTranscript {
  const mods: Mod[] = []
  let term = ""
  let statedCgpa: number | null = null
  let programme: string | undefined
  let earliestYear: number | undefined

  for (const raw of lines) {
    const line = raw.replace(WHITESPACE_RE, " ").trim()
    const cgpa = CGPA_RE.exec(line)
    if (cgpa) statedCgpa = Number(cgpa[1])

    if (!programme) {
      const prog = TRANSCRIPT_PROGRAMME_RE.exec(line)
      if (prog?.[1]?.trim()) programme = prog[1].trim()
    }

    const t = TERM_RE.exec(line)
    if (t) {
      term = `${t[1]} ${t[2].toUpperCase()}`
      const startYear = Number(t[1].slice(0, 4))
      if (Number.isFinite(startYear)) {
        earliestYear =
          earliestYear === undefined
            ? startYear
            : Math.min(earliestYear, startYear)
      }
      continue
    }

    const m = ROW_RE.exec(line)
    if (!m || !term) continue
    const [, code, name = "", au, grade] = m
    const g = grade.toUpperCase()
    const gp = GRADE_POINTS[g]
    const status: ModStatus =
      gp !== undefined ? "graded" : g === "PASS" ? "fgo" : "other"
    const locked = status === "graded" && LOCKED_NAME_RE.test(name)
    mods.push({
      id: `${term}|${code}|${mods.length}`,
      code,
      name,
      term,
      au: Number(au),
      grade: g,
      gp: gp ?? 0,
      status,
      locked
    })
  }
  return {
    mods,
    statedCgpa,
    format: "transcript",
    ...(programme ? { programme } : {}),
    ...(earliestYear !== undefined ? { admissionYear: earliestYear } : {})
  }
}

function termSortKey(term: string): number {
  const m = TERM_ORDER_RE.exec(term)
  if (!m) return 0
  const year = Number(m[1])
  const sub = m[3] ? Number(m[3]) : m[4] ? 2 + Number(m[4]) : 3
  return year * 10 + sub
}

interface PendingDegreeAuditRow {
  code: string
  nameParts: string[]
  metrics: {
    au: number
    grade: string
    courseType: string
    courseGroup: string
    fgoOptIn: boolean
  } | null
}

function matchDegreeAuditMetrics(text: string) {
  const m = DA_METRICS_TAIL_RE.exec(text)
  if (!m) return null
  return {
    prefix: text.slice(0, m.index).trim(),
    metrics: {
      au: Number(m[1]),
      grade: m[2],
      courseType: m[3],
      courseGroup: m[4] ?? "",
      fgoOptIn: /^yes$/i.test(m[5] ?? "")
    }
  }
}

function degreeAuditCourseGroup(
  courseGroup: string,
  courseType: string
): CourseGroup {
  for (const token of [courseGroup, courseType]) {
    const value = token.trim().toUpperCase()
    if (!value) continue
    if (value === "BDE" || value === "UE") return "BDE"
    if (value === "CORE" || value === "C") return "CORE"
    if (value === "MPE" || value === "PE" || value === "P") return "MPE"
    if (
      value === "ICC" ||
      value === "GER-CORE" ||
      value === "GER-PE" ||
      value === "GERCORE" ||
      value === "GERPE"
    ) {
      return "ICC"
    }
  }
  return "OTHER"
}

function cleanProgrammeLine(raw: string): {
  text: string
  endedAtCode: boolean
} {
  const stripped = raw
    .replace(DA_RIGHT_COL_LABEL_RE, "")
    .replace(WHITESPACE_RE, " ")
    .trim()
  const codeCut = DA_TRAILING_CODE_CUT_RE.exec(stripped)
  if (codeCut) return { text: codeCut[1].trim(), endedAtCode: true }
  return { text: stripped, endedAtCode: false }
}

function extractDegreeAuditProgramme(lines: string[]): {
  found: boolean
  value?: string
} {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (DA_HEADER_STOP_RE.test(line) || DA_TERM_RE.test(line)) break
    const match = DA_PROGRAMME_RE.exec(line)
    if (!match?.[1]) continue

    const first = cleanProgrammeLine(match[1])
    const parts = first.text ? [first.text] : []
    let endedAtCode = first.endedAtCode

    for (let j = i + 1; !endedAtCode && j < lines.length && j <= i + 2; j++) {
      const next = lines[j]
      if (
        DA_HEADER_STOP_RE.test(next) ||
        DA_TERM_RE.test(next) ||
        DA_NEXT_HEADER_LABEL_RE.test(next)
      ) {
        break
      }
      const cont = cleanProgrammeLine(next)
      if (!cont.text) break
      parts.push(cont.text)
      endedAtCode = cont.endedAtCode
    }

    const joined = parts.join(" ").replace(WHITESPACE_RE, " ").trim()
    if (!joined || DA_PII_RE.test(joined)) return { found: true }
    return { found: true, value: joined }
  }
  return { found: false }
}

/**
 * Parse lines extracted (without a midpoint split) from an NTU Degree Audit PDF
 * printed from a browser (`dars_result_ro`). Handles vertically centred metrics
 * when long course titles wrap across 2+ lines, and stops before `Courses
 * Registered`. When `headerLines` (left-column lines from page 1) are provided,
 * the programme name is extracted from them first to avoid right-column
 * leakage.
 */
export function parseDegreeAuditLines(
  lines: string[],
  headerLines?: string[]
): ParsedTranscript {
  const normalized = lines
    .map((raw) => raw.replace(WHITESPACE_RE, " ").trim())
    .filter(Boolean)
  const normalizedHeader = headerLines
    ?.map((raw) => raw.replace(WHITESPACE_RE, " ").trim())
    .filter(Boolean)
  const fullText = normalized.join(" ")

  const summaryCgpaMatch = DA_SUMMARY_CGPA_RE.exec(fullText)
  const summaryCgpa = summaryCgpaMatch ? Number(summaryCgpaMatch[1]) : null
  const quotaMatch = DA_QUOTA_RE.exec(fullText)
  const fgoQuota = quotaMatch ? Number(quotaMatch[1]) : null
  const exercisedCoreMatch = DA_EXERCISED_CORE_RE.exec(fullText)
  const fgoExercisedCore = exercisedCoreMatch
    ? Number(exercisedCoreMatch[1])
    : null
  const exercisedBdeMatch = DA_EXERCISED_BDE_RE.exec(fullText)
  const fgoExercisedBde = exercisedBdeMatch
    ? Number(exercisedBdeMatch[1])
    : null
  const headerProgramme = normalizedHeader
    ? extractDegreeAuditProgramme(normalizedHeader)
    : undefined
  // When left-column lines exist and contain a Programme row that was rejected
  // (e.g. leaked PII), do not fall back to merged full-width lines.
  const programmeMatch = headerProgramme?.found
    ? headerProgramme.value
    : extractDegreeAuditProgramme(normalized).value
  const requiredAu = parseStatedAuTargets(normalized)
  const admissionYearMatch = DA_ADMISSION_YEAR_RE.exec(fullText)
  let admissionYear = admissionYearMatch
    ? Number(admissionYearMatch[1])
    : undefined

  let term = ""
  let seenTerm = false
  let firstSemesterCgpa: number | null = null
  const termsSeen = new Set<string>()
  const byTerm = new Map<string, Omit<Mod, "id">[]>()
  let pending: PendingDegreeAuditRow | null = null

  const flushPending = () => {
    if (!pending || !pending.metrics || !term) {
      pending = null
      return
    }
    const { code, nameParts, metrics } = pending
    const name = nameParts.join(" ").replace(WHITESPACE_RE, " ").trim()
    const rawGrade = metrics.grade.toUpperCase()
    const gp = GRADE_POINTS[rawGrade]
    const isFgo =
      gp === undefined &&
      (rawGrade === "PASS" ||
        (metrics.fgoOptIn && (rawGrade === "P" || rawGrade === "NR")))
    const status: ModStatus =
      gp !== undefined ? "graded" : isFgo ? "fgo" : "other"
    const grade = isFgo && rawGrade === "P" ? "PASS" : rawGrade
    const locked = status === "graded" && LOCKED_NAME_RE.test(name)
    const bde = DA_BDE_TYPE_RE.test(metrics.courseType)
    const courseGroup = degreeAuditCourseGroup(
      metrics.courseGroup,
      metrics.courseType
    )
    const bucket = byTerm.get(term) ?? []
    bucket.push({
      code,
      name,
      term,
      au: metrics.au,
      grade,
      gp: gp ?? 0,
      status,
      locked,
      ...(bde ? { bde: true } : {}),
      courseGroup
    })
    byTerm.set(term, bucket)
    pending = null
  }

  for (const line of normalized) {
    if (DA_STOP_RE.test(line)) {
      flushPending()
      break
    }

    const t = DA_TERM_RE.exec(line)
    if (t) {
      flushPending()
      const year = Number(t[1])
      term = `${year}-${year + 1} ${t[2].replace(WHITESPACE_RE, " ").toUpperCase()}`
      termsSeen.add(term)
      seenTerm = true
      continue
    }

    if (seenTerm && firstSemesterCgpa === null) {
      const semCgpa = DA_SEMESTER_CGPA_RE.exec(line)
      if (semCgpa) firstSemesterCgpa = Number(semCgpa[1])
    }

    if (!term) continue

    if (DA_FOOTER_RE.test(line)) {
      flushPending()
      term = ""
      continue
    }

    if (DA_IGNORE_RE.test(line)) continue

    const codeMatch = DA_CODE_START_RE.exec(line)
    if (codeMatch) {
      flushPending()
      const code = codeMatch[1]
      const rest = (codeMatch[2] ?? "").trim()
      const matched = rest ? matchDegreeAuditMetrics(rest) : null
      if (matched) {
        pending = {
          code,
          nameParts: matched.prefix ? [matched.prefix] : [],
          metrics: matched.metrics
        }
      } else {
        pending = {
          code,
          nameParts: rest ? [rest] : [],
          metrics: null
        }
      }
      continue
    }

    if (pending) {
      if (!pending.metrics) {
        const matched = matchDegreeAuditMetrics(line)
        if (matched) {
          if (matched.prefix) pending.nameParts.push(matched.prefix)
          pending.metrics = matched.metrics
          continue
        }
      }
      pending.nameParts.push(line)
    }
  }
  flushPending()

  // Degree Audit lists newest semester first; sort chronologically to match
  // official transcripts while keeping row order within each semester.
  const ordered = [...byTerm.entries()]
    .sort(([a], [b]) => termSortKey(a) - termSortKey(b))
    .flatMap(([, rows]) => rows)
  const mods: Mod[] = ordered.map((row, i) => ({
    ...row,
    id: `${row.term}|${row.code}|${i}`
  }))

  const parsedFgoCore = mods
    .filter((m) => m.status === "fgo" && !m.bde)
    .reduce((s, m) => s + m.au, 0)
  const parsedFgoBde = mods
    .filter((m) => m.status === "fgo" && m.bde)
    .reduce((s, m) => s + m.au, 0)
  const extraCore =
    fgoExercisedCore !== null
      ? Math.max(0, fgoExercisedCore - parsedFgoCore)
      : 0
  const extraBde =
    fgoExercisedBde !== null ? Math.max(0, fgoExercisedBde - parsedFgoBde) : 0
  const extraFgoUsed =
    extraCore > 0 || extraBde > 0 ? { core: extraCore, bde: extraBde } : null

  if (admissionYear === undefined && termsSeen.size > 0) {
    const earliest = [...termsSeen].sort(
      (a, b) => termSortKey(a) - termSortKey(b)
    )[0]
    const yearMatch = /^(\d{4})/.exec(earliest)
    if (yearMatch) admissionYear = Number(yearMatch[1])
  }

  return {
    mods,
    statedCgpa: summaryCgpa ?? firstSemesterCgpa,
    format: "degree_audit",
    fgoQuota,
    extraFgoUsed,
    ...(programmeMatch ? { programme: programmeMatch } : {}),
    ...(requiredAu ? { requiredAu } : {}),
    ...(admissionYear !== undefined ? { admissionYear } : {})
  }
}

const EARNED_GRADES = new Set([
  "A+",
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "D+",
  "D",
  "P",
  "PASS",
  "S",
  "EX",
  "TC",
  "DI"
])

export interface ModBucketSummary {
  core: number
  majorPe: number
  icc: number
  bde: number
  other: number
  total: number
  inProgress: number
}

/**
 * Sum earned AUs per requirement bucket from Degree Audit rows using an
 * explicit allowlist of earned grades, deduplicated by course code. In-progress
 * (`IP`) rows without an earned row for the same code are tracked separately in
 * `inProgress` and excluded from `total`.
 */
export function summariseModBuckets(mods: ParsedMod[]): ModBucketSummary {
  const summary: ModBucketSummary = {
    core: 0,
    majorPe: 0,
    icc: 0,
    bde: 0,
    other: 0,
    total: 0,
    inProgress: 0
  }
  const earnedCodes = new Set<string>()
  for (const m of mods) {
    if (!(m.au > 0)) continue
    const grade = m.grade.toUpperCase()
    if (!EARNED_GRADES.has(grade)) continue
    const code = m.code.trim().toUpperCase()
    if (earnedCodes.has(code)) continue
    earnedCodes.add(code)
    switch (m.courseGroup ?? "OTHER") {
      case "CORE":
        summary.core += m.au
        break
      case "MPE":
        summary.majorPe += m.au
        break
      case "ICC":
        summary.icc += m.au
        break
      case "BDE":
        summary.bde += m.au
        break
      default:
        summary.other += m.au
    }
    summary.total += m.au
  }

  const ipCodes = new Set<string>()
  for (const m of mods) {
    if (!(m.au > 0)) continue
    if (m.grade.toUpperCase() !== "IP") continue
    const code = m.code.trim().toUpperCase()
    if (earnedCodes.has(code) || ipCodes.has(code)) continue
    ipCodes.add(code)
    summary.inProgress += m.au
  }

  return summary
}

/** CGPA over letter-graded modules, treating `selected` as Flexible-Graded. */
export function cgpa(mods: Mod[], selected: ReadonlySet<string> = new Set()) {
  let points = 0
  let au = 0
  for (const m of mods) {
    if (m.status !== "graded" || selected.has(m.id)) continue
    points += m.au * m.gp
    au += m.au
  }
  return au > 0 ? points / au : 0
}

export interface ExtraUsage {
  /** Core / ICC / MPE AU already FGO'd but missing from the transcript. */
  core: number
  /** BDE AU already FGO'd but missing from the transcript. */
  bde: number
}

/**
 * Quota used so far: modules already Pass on the transcript, the picks, and
 * `extra` for earlier FGO / S/U that the transcript hides (a No Record module
 * is removed from the external transcript but still used quota).
 */
export function quotaUsage(
  mods: Mod[],
  picked: ReadonlySet<string>,
  bde: ReadonlySet<string>,
  extra: ExtraUsage = { core: 0, bde: 0 }
) {
  let total = extra.core + extra.bde
  let core = extra.core
  for (const m of mods) {
    if (m.status !== "fgo" && !picked.has(m.id)) continue
    total += m.au
    if (!bde.has(m.id)) core += m.au
  }
  return { total, core }
}

/**
 * Best subset of eligible modules to FGO. Maximising a ratio, so Dinkelbach:
 * for a target lambda, a set S reaches lambda iff sum(au * (lambda - gp)) over
 * S is at least lambda*A - P. Solve that as a 2D knapsack (total AU, core AU),
 * move lambda to the result, repeat until it stops improving.
 */
export function optimise(
  mods: Mod[],
  opts: { quota: number; bde: ReadonlySet<string>; extra?: ExtraUsage }
): Set<string> {
  const { quota, bde, extra } = opts
  const used = quotaUsage(mods, new Set(), bde, extra)
  // AU come in halves at most, so scale by 2 to stay on an integer grid.
  const capT = Math.max(0, Math.round((quota - used.total) * 2))
  const capC = Math.max(0, Math.round((FGO_CORE_SUBCAP - used.core) * 2))
  const items = mods.filter(
    (m) => m.status === "graded" && !m.locked && m.au > 0
  )

  let best = new Set<string>()
  let bestCgpa = cgpa(mods)
  let lambda = bestCgpa

  for (let iter = 0; iter < 30; iter++) {
    const picked = knapsack(items, lambda, capT, capC, bde)
    const next = cgpa(mods, picked)
    if (picked.size === 0 || next <= bestCgpa + 1e-12) break
    best = picked
    bestCgpa = next
    lambda = next
  }
  return best
}

function knapsack(
  items: Mod[],
  lambda: number,
  capT: number,
  capC: number,
  bde: ReadonlySet<string>
): Set<string> {
  const w = capC + 1
  const size = (capT + 1) * w
  let dp = new Float64Array(size)
  const take: Uint8Array[] = []

  for (const m of items) {
    const a = Math.round(m.au * 2)
    const c = bde.has(m.id) ? 0 : a
    const v = m.au * (lambda - m.gp)
    const next = dp.slice()
    const took = new Uint8Array(size)
    for (let t = a; t <= capT; t++) {
      for (let k = c; k <= capC; k++) {
        const cand = dp[(t - a) * w + (k - c)] + v
        if (cand > next[t * w + k] + 1e-12) {
          next[t * w + k] = cand
          took[t * w + k] = 1
        }
      }
    }
    dp = next
    take.push(took)
  }

  const out = new Set<string>()
  let t = capT
  let k = capC
  for (let i = items.length - 1; i >= 0; i--) {
    if (!take[i][t * w + k]) continue
    const a = Math.round(items[i].au * 2)
    out.add(items[i].id)
    t -= a
    if (!bde.has(items[i].id)) k -= a
  }
  return out
}

interface TextItem {
  str: string
  x: number
  y: number
}

function groupColumnLines(col: TextItem[]): string[] {
  const lines: string[] = []
  const sorted = col
    .filter((i) => i.str.trim())
    .sort((a, b) => b.y - a.y || a.x - b.x)
  let row: TextItem[] = []
  const flush = () => {
    if (row.length)
      lines.push(
        row
          .sort((a, b) => a.x - b.x)
          .map((i) => i.str)
          .join(" ")
      )
    row = []
  }
  for (const it of sorted) {
    if (row.length && Math.abs(row[0].y - it.y) > 2.5) flush()
    row.push(it)
  }
  flush()
  return lines
}

/** Rebuild reading-order lines from positioned PDF text, one column at a time. */
export function itemsToLines(items: TextItem[], pageWidth: number): string[] {
  return [
    ...groupColumnLines(items.filter((i) => i.x < pageWidth / 2)),
    ...groupColumnLines(items.filter((i) => i.x >= pageWidth / 2))
  ]
}

/** Rebuild reading-order lines without a midpoint column split. */
export function itemsToSingleColumnLines(items: TextItem[]): string[] {
  return groupColumnLines(items)
}

type ProducerBucket =
  | "oracle"
  | "itext"
  | "browser"
  | "quartz"
  | "office"
  | "scanner"
  | "pdf_tool"
  | "other"
  | "none"

const PRODUCER_BUCKETS: [Exclude<ProducerBucket, "other" | "none">, RegExp][] =
  [
    ["oracle", /oracle|bi publisher|peoplesoft/i],
    ["itext", /itext/i],
    ["browser", /chrome|chromium|firefox|safari|mozilla|skia|webkit|headless/i],
    ["quartz", /quartz pdfcontext|macos/i],
    ["office", /microsoft|word|excel|powerpoint|libreoffice|google docs/i],
    [
      "scanner",
      /scan|camscanner|adobe scan|abbyy|ocr|tesseract|\bhpj?\b|canon|epson|brother/i
    ],
    [
      "pdf_tool",
      /adobe|acrobat|pdfium|ghostscript|foxit|nitro|ilovepdf|smallpdf|pdfkit|reportlab|pypdf|fpdf|weasyprint|puppeteer/i
    ]
  ]

function classifyProducer(metadata: unknown): ProducerBucket {
  const info =
    metadata && typeof metadata === "object" && "info" in metadata
      ? (metadata as { info?: Record<string, unknown> }).info
      : undefined
  const raw = [info?.Producer, info?.Creator]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ")
  if (!raw) return "none"
  return PRODUCER_BUCKETS.find(([, re]) => re.test(raw))?.[0] ?? "other"
}

// Where reading a transcript failed, for error reports. Carries counts only,
// never transcript text.
export type TranscriptStage = "load_pdf" | "extract_text" | "parse"
type TranscriptInfo = {
  pages?: number
  lines?: number
  items?: number
  empty_pages?: number
  orientation?: "portrait" | "landscape" | "mixed"
  producer_bucket?: ProducerBucket
  /** Whether the bytes start like a PDF, whatever type the browser gave. */
  pdf_header?: boolean
  /** What failed within the load_pdf stage. */
  load_step?: "read_file" | "load_reader" | "open_pdf"
  /** Name of the browser error behind the failure, e.g. NotFoundError. */
  cause_name?: string
  bytes: number
} & Partial<TranscriptDiagnostics>

// Anonymous shape of what was read, to tell "wrong file" from "our parser
// missed a real transcript" when nothing parses. Counts, flags and masked line
// shapes only (letters become A/a, digits 9), never transcript text.
interface TranscriptDiagnostics {
  chars: number
  alnum_chars: number
  digit_chars: number
  non_ascii_chars: number
  max_line_len: number
  term_lines: number
  code_lines: number
  rows_without_term: number
  year_lines: number
  grade_ending_lines: number
  mods_fgo: number
  mods_other: number
  has_cgpa_line: boolean
  markers: string[]
  unmatched_shapes: string[]
  sample_shapes: string[]
  top_shapes: string[]
  unsplit_mods?: number
  unsplit_term_lines?: number
  unsplit_markers?: string[]
  unsplit_unmatched_shapes?: string[]
}

// Loose phrases any NTU transcript, results printout or NIE progress report
// tends to carry (other programmes word these differently, so match widely).
const MARKERS: [string, RegExp][] = [
  ["ntu", /nanyang|\bNTU\b|national institute of education/i],
  ["degree_audit", /degree\s+audit|dars_result/i],
  ["student", /(name\s+of\s+student|student\s+name|\bstudent\b)/i],
  ["matric", /matric/i],
  ["programme", /programme|program\b/i],
  ["results", /transcript|examination\s+results|academic\s+(record|progress)/i],
  ["au", /academic\s+units|\bAUs?\b/i],
  ["grades", /grade\s*point|\bCGPA\b|\bGPA\b/i],
  ["end", /end\s+of\s+(results|transcript|record)/i]
]

// Code-like row start (NTU codes such as SC1003 or HW0288), kept loose.
const CODE_LINE_RE = /^\*?\s*[A-Z]{2,6}\s?\d{3,4}[A-Z]?\b/
const YEAR_RE = /(?:^|\s|AY)20[1-3]\d(?=$|[\s/-])/i
const GRADE_ENDING_RE =
  /\b(?:A\+|A-|A|B\+|B-|B|C\+|C|D\+|D|F|PASS|FAIL|EX|TC|IP|S|U|W|LOA|NR|IC|ABS)(?:\s+\d{1,2}\.\d{1,2})?$/i

export function transcriptDiagnostics(
  lines: string[],
  parsed?: ParsedTranscript
): TranscriptDiagnostics {
  const text = lines.join("\n")
  const shape = (l: string) =>
    l
      .replace(WHITESPACE_RE, " ")
      .trim()
      .replace(UPPERCASE_RE, "A")
      .replace(LOWERCASE_RE, "a")
      .replace(DIGIT_RE, "9")
      .replace(REPEATED_CHAR_RE, "$1")
      .slice(0, 40)

  let seenTerm = false
  let termLines = 0
  let rowsWithoutTerm = 0
  let yearLines = 0
  let gradeEndingLines = 0
  let alnumChars = 0
  let digitChars = 0
  let nonAsciiChars = 0
  let maxLineLen = 0
  const codeLines: string[] = []
  const shapeCounts = new Map<string, number>()
  const sampleShapes: string[] = []
  const sampleSeen = new Set<string>()

  for (const raw of lines) {
    const norm = raw.replace(WHITESPACE_RE, " ").trim()
    if (norm.length > maxLineLen) maxLineLen = norm.length
    for (let i = 0; i < norm.length; i++) {
      const c = norm.charCodeAt(i)
      if (c > 127) {
        nonAsciiChars++
      } else if (c >= 48 && c <= 57) {
        digitChars++
        alnumChars++
      } else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
        alnumChars++
      }
    }
    if (CODE_LINE_RE.test(raw)) codeLines.push(raw)
    if (TERM_RE.test(norm)) {
      termLines++
      seenTerm = true
    } else if (!seenTerm && ROW_RE.test(norm)) {
      rowsWithoutTerm++
    }
    if (YEAR_RE.test(norm)) yearLines++
    if (GRADE_ENDING_RE.test(norm) && !ROW_RE.test(norm)) gradeEndingLines++
    if (norm) {
      const s = shape(norm)
      shapeCounts.set(s, (shapeCounts.get(s) ?? 0) + 1)
      if (sampleShapes.length < 5 && !sampleSeen.has(s)) {
        sampleSeen.add(s)
        sampleShapes.push(s)
      }
    }
  }

  const mods = parsed?.mods ?? []
  return {
    chars: text.length,
    alnum_chars: alnumChars,
    digit_chars: digitChars,
    non_ascii_chars: nonAsciiChars,
    max_line_len: maxLineLen,
    term_lines: termLines,
    code_lines: codeLines.length,
    rows_without_term: rowsWithoutTerm,
    year_lines: yearLines,
    grade_ending_lines: gradeEndingLines,
    mods_fgo: mods.filter((m) => m.status === "fgo").length,
    mods_other: mods.filter((m) => m.status === "other").length,
    has_cgpa_line: CGPA_RE.test(text),
    markers: MARKERS.filter(([, re]) => re.test(text)).map(([k]) => k),
    unmatched_shapes: [
      ...new Set(
        codeLines
          .filter((l) => !ROW_RE.test(l.replace(WHITESPACE_RE, " ").trim()))
          .map(shape)
      )
    ].slice(0, 3),
    sample_shapes: sampleShapes,
    top_shapes: [...shapeCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([s, n]) => `${n}x ${s}`)
  }
}

export class TranscriptReadError extends Error {
  constructor(
    readonly stage: TranscriptStage,
    readonly cause: unknown,
    readonly info: TranscriptInfo
  ) {
    super(
      `Transcript ${stage} failed: ${cause instanceof Error ? cause.message : String(cause)}`
    )
    this.name = "TranscriptReadError"
  }
}

export class NoTranscriptTextError extends Error {
  constructor(readonly info?: TranscriptInfo) {
    super(
      "This PDF has no selectable text. Upload the original transcript PDF rather than a scan or photo."
    )
    this.name = "NoTranscriptTextError"
  }
}

export class InvalidTranscriptPdfError extends Error {
  constructor(readonly info?: TranscriptInfo) {
    super(
      "This file is not a readable PDF. Upload the original transcript PDF."
    )
    this.name = "InvalidTranscriptPdfError"
  }
}

export class UnavailableFileError extends Error {
  constructor(readonly info?: TranscriptInfo) {
    super(
      "This file could not be opened. It may have been moved, deleted or not downloaded yet. Save it to your device, then choose it again."
    )
    this.name = "UnavailableFileError"
  }
}

export class NotATranscriptError extends Error {
  constructor(readonly info?: TranscriptInfo) {
    super(
      "This PDF does not look like a transcript. Upload the official transcript PDF or a Degree Audit PDF."
    )
    this.name = "NotATranscriptError"
  }
}

export class NoGradedModulesError extends Error {
  constructor(readonly info?: TranscriptInfo) {
    super(
      "No letter-graded modules were found in this PDF. Upload one with at least one letter grade."
    )
    this.name = "NoGradedModulesError"
  }
}

// Errors caused by the file the user chose, not by a bug. Shown to the user
// as is and not reported.
export function isExpectedTranscriptError(e: unknown) {
  return (
    e instanceof NoTranscriptTextError ||
    e instanceof InvalidTranscriptPdfError ||
    e instanceof UnavailableFileError ||
    e instanceof NotATranscriptError ||
    e instanceof NoGradedModulesError
  )
}

function hasGradedModules(parsed: ParsedTranscript) {
  return parsed.mods.some((m) => m.status === "graded" && m.au > 0)
}

// A real transcript has dozens of lines; a handful means a different document.
const MIN_TRANSCRIPT_LINES = 5

function looksLikeTranscript(
  parsed: ParsedTranscript,
  diag: TranscriptDiagnostics,
  singleParsed: ParsedTranscript,
  singleDiag: TranscriptDiagnostics
) {
  return (
    parsed.mods.length > 0 ||
    diag.markers.length > 0 ||
    diag.term_lines > 0 ||
    diag.has_cgpa_line ||
    singleParsed.mods.length > 0 ||
    singleDiag.markers.length > 0 ||
    singleDiag.term_lines > 0 ||
    singleDiag.has_cgpa_line
  )
}

// The browser only opens the chosen file here, so one that has since moved, been
// deleted or never synced from cloud storage fails at this point.
async function readFileBytes(file: File) {
  try {
    return await file.arrayBuffer()
  } catch (e) {
    if (
      e instanceof Error &&
      (e.name === "NotFoundError" || e.name === "NotReadableError")
    ) {
      throw new UnavailableFileError({ bytes: file.size, cause_name: e.name })
    }
    throw e
  }
}

// The PDF spec allows the header anywhere in the first 1024 bytes.
const hasPdfHeader = (data: ArrayBuffer) =>
  new TextDecoder("latin1")
    .decode(new Uint8Array(data, 0, Math.min(data.byteLength, 1024)))
    .includes("%PDF-")

export async function readTranscriptPdf(file: File): Promise<ParsedTranscript> {
  // Only the file picker filters by type; a drop can be an image or, as in
  // issue #489, an empty web page.
  if (/^(image|text)\//.test(file.type)) {
    throw new InvalidTranscriptPdfError({ bytes: file.size })
  }
  const info: TranscriptInfo = { bytes: file.size }
  const loading = <T>(
    step: TranscriptInfo["load_step"],
    promise: Promise<T>
  ): Promise<T> =>
    promise.catch((e: unknown) => {
      info.load_step ??= step
      throw e
    })
  let stage: TranscriptStage = "load_pdf"
  try {
    const [pdfjs, { default: PdfWorker }, data] = await Promise.all([
      loading("load_reader", import("pdfjs-dist/legacy/build/pdf.mjs")),
      loading(
        "load_reader",
        import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker")
      ),
      loading("read_file", readFileBytes(file))
    ])
    info.pdf_header = hasPdfHeader(data)
    pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker()
    const pdf = await loading("open_pdf", pdfjs.getDocument({ data }).promise)
    info.pages = pdf.numPages
    if (typeof pdf.getMetadata === "function") {
      const metadata = await pdf.getMetadata().catch(() => null)
      info.producer_bucket = classifyProducer(metadata)
    }
    stage = "extract_text"
    const lines: string[] = []
    const pagesItems: TextItem[][] = []
    const pageWidths: number[] = []
    let itemCount = 0
    let emptyPages = 0
    let portraitPages = 0
    let landscapePages = 0
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p)
      const { width, height } = page.getViewport({ scale: 1 })
      if (typeof height === "number" && height > 0) {
        if (width > height) landscapePages++
        else portraitPages++
      }
      // pdfjs getTextContent does `for await` over a ReadableStream, which
      // Safari lacks ("undefined is not a function"), so drain it by hand.
      const reader = page.streamTextContent().getReader()
      const items: TextItem[] = []
      for (let r = await reader.read(); !r.done; r = await reader.read()) {
        for (const i of r.value.items) {
          if ("str" in i) {
            items.push({ str: i.str, x: i.transform[4], y: i.transform[5] })
            if (i.str.trim()) itemCount++
          }
        }
      }
      pagesItems.push(items)
      pageWidths.push(width)
      const pageLines = itemsToLines(items, width)
      if (pageLines.length === 0) emptyPages++
      lines.push(...pageLines)
    }
    info.lines = lines.length
    info.items = itemCount
    info.empty_pages = emptyPages
    if (portraitPages > 0 || landscapePages > 0) {
      info.orientation =
        portraitPages > 0 && landscapePages > 0
          ? "mixed"
          : landscapePages > 0
            ? "landscape"
            : "portrait"
    }
    if (!lines.some((line) => line.trim())) {
      throw new NoTranscriptTextError(info)
    }
    stage = "parse"
    const parsed = parseTranscriptLines(lines)
    if (hasGradedModules(parsed)) return parsed

    const singleLines = pagesItems.flatMap(itemsToSingleColumnLines)
    const singleParsed = parseTranscriptLines(singleLines)
    if (hasGradedModules(singleParsed)) return singleParsed

    const leftHeaderLines =
      pagesItems.length > 0 && pageWidths[0] > 0
        ? groupColumnLines(pagesItems[0].filter((i) => i.x < pageWidths[0] / 2))
        : undefined
    const degreeAuditParsed = parseDegreeAuditLines(
      singleLines,
      leftHeaderLines
    )
    if (hasGradedModules(degreeAuditParsed)) return degreeAuditParsed

    const diag = transcriptDiagnostics(lines, parsed)
    const singleDiag = transcriptDiagnostics(singleLines, singleParsed)
    diag.unsplit_mods = singleParsed.mods.length + degreeAuditParsed.mods.length
    diag.unsplit_term_lines = singleDiag.term_lines
    diag.unsplit_markers = singleDiag.markers
    diag.unsplit_unmatched_shapes = singleDiag.unmatched_shapes

    const anyParsedMods =
      parsed.mods.length > 0 ||
      singleParsed.mods.length > 0 ||
      degreeAuditParsed.mods.length > 0
    const singleText = singleLines.join("\n")
    const degreeAuditNoResults =
      singleDiag.markers.includes("degree_audit") &&
      /\bCourses\s+Registered\b/i.test(singleText) &&
      !/\bExamination\s+Results\b/i.test(singleText)
    if (anyParsedMods || degreeAuditNoResults) {
      throw new NoGradedModulesError({ ...info, ...diag })
    }
    if (
      lines.length < MIN_TRANSCRIPT_LINES ||
      !looksLikeTranscript(parsed, diag, singleParsed, singleDiag)
    ) {
      throw new NotATranscriptError({ ...info, ...diag })
    }
    Object.assign(info, diag)
    throw new Error("no modules found")
  } catch (e) {
    if (
      e instanceof NoTranscriptTextError ||
      e instanceof UnavailableFileError ||
      e instanceof NotATranscriptError ||
      e instanceof NoGradedModulesError
    )
      throw e
    if (
      stage === "load_pdf" &&
      e instanceof Error &&
      e.name === "InvalidPDFException"
    ) {
      throw new InvalidTranscriptPdfError(info)
    }
    if (e instanceof Error) info.cause_name = e.name
    throw new TranscriptReadError(stage, e, info)
  }
}

/** How a dropped file arrived. Absent when it came from the file picker. */
export interface TranscriptDrop {
  drop_files: number
  /** Dragged out of a web page (a link or image), not from a folder. */
  drop_from_page: boolean
  drop_folder: boolean
}

// Call during the drop event: the browser empties dataTransfer afterwards.
export function describeDrop(data: DataTransfer): TranscriptDrop {
  return {
    drop_files: data.files.length,
    drop_from_page: ["text/uri-list", "text/html"].some((t) =>
      data.types.includes(t)
    ),
    drop_folder: Boolean(data.items?.[0]?.webkitGetAsEntry?.()?.isDirectory)
  }
}

// Dragging a link or some text can give a drop with no file in it.
export const EMPTY_DROP_MESSAGE =
  "There was no file in what you dropped. Save the PDF to your device, then drop it here or choose it."

export const emptyDropProps = (drop: TranscriptDrop) => ({
  stage: "no_file",
  source: "drop",
  ...drop
})

function fileExtBucket(name: string) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase()
  if (!ext) return "none"
  if (ext === "pdf") return "pdf"
  if (/^(x?html?|mhtml|webarchive|webloc|url)$/.test(ext)) return "web_page"
  if (/^(png|jpe?g|heic|webp|gif)$/.test(ext)) return "image"
  if (/^(crdownload|download|part|icloud)$/.test(ext)) return "incomplete"
  return "other"
}

function fileAgeBucket(lastModified: number) {
  const minutes = (Date.now() - lastModified) / 60_000
  if (minutes < 1) return "under_1m"
  if (minutes < 60) return "under_1h"
  if (minutes < 1440) return "under_1d"
  return "over_1d"
}

// Properties for reportError / upload_failed when a transcript upload fails.
// The file name often holds the student's name, so only a fixed category of
// its extension is sent, never the name or the raw extension.
export function transcriptErrorProps(
  e: unknown,
  file: File,
  drop?: TranscriptDrop
) {
  return {
    ...transcriptStageProps(e, file),
    source: drop ? "drop" : "picker",
    ...drop,
    file_ext: fileExtBucket(file.name),
    file_age: fileAgeBucket(file.lastModified)
  }
}

function transcriptStageProps(e: unknown, file: File) {
  if (e instanceof TranscriptReadError) {
    return { stage: e.stage, ...e.info, file_type: file.type }
  }
  if (e instanceof NoTranscriptTextError) {
    return {
      stage: "no_text",
      bytes: file.size,
      ...e.info,
      file_type: file.type
    }
  }
  if (e instanceof InvalidTranscriptPdfError) {
    return {
      stage: "invalid_pdf",
      bytes: file.size,
      ...e.info,
      file_type: file.type
    }
  }
  if (e instanceof UnavailableFileError) {
    return {
      stage: "file_unavailable",
      bytes: file.size,
      ...e.info,
      file_type: file.type
    }
  }
  if (e instanceof NotATranscriptError) {
    return {
      stage: "not_a_transcript",
      bytes: file.size,
      ...e.info,
      file_type: file.type
    }
  }
  if (e instanceof NoGradedModulesError) {
    return {
      stage: "no_graded_modules",
      bytes: file.size,
      ...e.info,
      file_type: file.type
    }
  }
  return { stage: "no_modules", bytes: file.size, file_type: file.type }
}

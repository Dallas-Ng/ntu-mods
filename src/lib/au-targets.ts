// Required AUs a student's progress is measured against. The student's own edit
// wins, then the "AU Requirements" table printed in their Degree Audit, then the
// published requirements for the chosen programme (latest intake only).

export interface AuTargets {
  core: number
  majorPe: number
  icc: number
  bde: number
  /** Can exceed the four buckets, e.g. scholar programme AUs. */
  total: number
}

export type AuTargetSource = "edited" | "degree_audit" | "programme"

const MAX_AU = 400
const TARGET_KEYS = ["core", "majorPe", "icc", "bde", "total"] as const

const bucketSum = (t: AuTargets) => t.core + t.majorPe + t.icc + t.bde

export function isAuTargets(value: unknown): value is AuTargets {
  if (!value || typeof value !== "object") return false
  const targets = value as Record<string, unknown>
  return TARGET_KEYS.every((key) => {
    const au = targets[key]
    return typeof au === "number" && au >= 0 && au <= MAX_AU
  })
}

/** A typed AU value, or undefined when it is blank or out of range. */
export function parseAuInput(raw: string): number | undefined {
  const text = raw.trim()
  if (!text) return undefined
  const value = Number(text)
  return value >= 0 && value <= MAX_AU ? value : undefined
}

/**
 * Apply edits. Unless the total is edited itself, it moves by the same amount
 * as the buckets, so AUs outside the four buckets are kept.
 */
export function editAuTargets(
  base: AuTargets,
  changes: Partial<AuTargets>
): AuTargets {
  const { core, majorPe, icc, bde, total } = { ...base, ...changes }
  const next = { core, majorPe, icc, bde, total }
  if (changes.total === undefined) {
    next.total = Math.max(0, base.total + bucketSum(next) - bucketSum(base))
  }
  return next
}

/**
 * Pick the targets to use. The PDF's figures are for the degree the student is
 * enrolled in, so they are skipped when a different programme is chosen.
 */
export function resolveAuTargets({
  edited,
  stated,
  programme,
  statedProgrammeId,
  selectedProgrammeId
}: {
  edited?: AuTargets
  stated?: AuTargets
  programme?: AuTargets
  /** Programme matched from the PDF, if any. */
  statedProgrammeId?: string
  selectedProgrammeId?: string
}): { targets: AuTargets; source: AuTargetSource } | undefined {
  if (edited) return { targets: edited, source: "edited" }
  const otherProgramme = Boolean(
    statedProgrammeId &&
    selectedProgrammeId &&
    statedProgrammeId !== selectedProgrammeId
  )
  if (stated && !otherProgramme) {
    return { targets: stated, source: "degree_audit" }
  }
  return programme ? { targets: programme, source: "programme" } : undefined
}

const TABLE_START_RE = /^AU\s+Requirements$/i
const TABLE_STOP_RE = /^(?:Minimum\s+AU|Legend|Examination\s+Results)\b/i
// "58 50 0 8 0", with the row label before it unless the label wrapped.
const NUMBERS_RE = /(?:^|\s)(\d{1,3}(?:\.\d)?)(?:\s+-?\d{1,3}(?:\.\d)?){2,}$/
const ROW_LABELS: [keyof AuTargets, RegExp][] = [
  ["core", /^Core\s+Courses\b/i],
  ["majorPe", /^Major\s+(?:Prescribed|PE)\b/i],
  ["icc", /^ICC\b/i],
  ["bde", /^(?:Broadening|BDE)\b/i],
  ["total", /^Total\s+\d/i]
]

/**
 * Read the "AU Required" column of a Degree Audit's AU Requirements table.
 * Wrapped labels put the numbers on a line of their own. Returns undefined
 * unless the rows add up to the stated total, so a layout with rows this does
 * not know about is never half-read.
 */
export function parseStatedAuTargets(lines: string[]): AuTargets | undefined {
  const start = lines.findIndex((line) => TABLE_START_RE.test(line))
  if (start < 0) return undefined
  const found: Partial<AuTargets> = {}
  let row: keyof AuTargets | undefined
  for (const line of lines.slice(start + 1)) {
    if (TABLE_STOP_RE.test(line)) break
    row = ROW_LABELS.find(([, label]) => label.test(line))?.[0] ?? row
    const numbers = NUMBERS_RE.exec(line)
    if (!row || !numbers) continue
    if (found[row] !== undefined) return undefined
    found[row] = Number(numbers[1])
    if (row === "total") break
    row = undefined
  }
  const { core, total } = found
  if (!core || !total) return undefined
  const targets = { majorPe: 0, icc: 0, bde: 0, ...found, core, total }
  return bucketSum(targets) === total ? targets : undefined
}

// The shape of NTU's programme AU data and the sums over it. Kept free of
// `import.meta.glob`, so the social cards can use it under plain tsx.

import type { ProgrammeCategory } from "./programme-au-categories"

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

/** Programmes on Compare Programmes until the student picks their own. */
export const DEFAULT_COMPARE_IDS = [
  "single-major/computer-science-pi",
  "single-major/data-science-and-artificial-intelligence",
  "single-major/computer-engineering-pi"
]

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

/** A programme's usual AU each semester, or 0 when it is not known. */
export const auPerSemester = (total: number, durationYears: number) =>
  durationYears > 0 && total > 0 ? Math.round(total / (durationYears * 2)) : 0

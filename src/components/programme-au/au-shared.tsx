import { Info } from "lucide-react"

import { MINOR_AU_REQUIREMENT, resolveAu } from "@/lib/programme-au-buckets"
import type {
  BucketSummary,
  ProgrammeAuEntry
} from "@/lib/programme-au-buckets"
import { cn } from "@/lib/utils"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { ExternalLinkIcon, TextLink } from "@/components/ui/text-link"

export const fmtAu = (value: number) =>
  Number.isInteger(value) ? String(value) : value.toFixed(1)

export function formatCohortDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(date)
}

export function CohortNotice({
  label,
  showGuideLink = false,
  multipleCohorts = false
}: {
  label: string
  showGuideLink?: boolean
  multipleCohorts?: boolean
}) {
  return (
    <Alert variant="warning" role="note">
      <Info />
      <AlertDescription>
        <p>
          Based on the latest {label} Year 1 intake. If you matriculated in an
          earlier batch, check your{" "}
          <TextLink href="/tools/degree-audit">Degree Audit</TextLink>
          {showGuideLink && (
            <>
              {" "}
              or read the{" "}
              <TextLink href="/articles/ntu-degree-audit-guide">
                Degree Audit guide
              </TextLink>
            </>
          )}
          .
          {multipleCohorts &&
            " You can switch cohort below if you matriculated in another year."}
        </p>
      </AlertDescription>
    </Alert>
  )
}

export function CohortSourceMeta({
  updatedOn,
  sourceUrl
}: {
  updatedOn: string
  sourceUrl: string
}) {
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span>Updated {formatCohortDate(updatedOn)}</span>
      <TextLink
        href={sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-xs">
        Official NTU PDF
        <ExternalLinkIcon className="size-3 text-current" />
      </TextLink>
    </div>
  )
}

export function DetectedProgrammeNote({
  programme,
  format,
  matched
}: {
  programme?: string
  format?: "transcript" | "degree_audit"
  matched?: boolean
}) {
  if (!programme) return null
  const doc = format === "transcript" ? "transcript" : "Degree Audit"
  return (
    <p className="text-muted-foreground text-xs leading-relaxed">
      {matched
        ? `Matched from your ${doc}: ${programme}.`
        : `Your ${doc} lists ${programme}. Select the matching programme above.`}
    </p>
  )
}

export function OlderIntakeNotice({
  cohort,
  cohortLabel,
  admissionYear,
  context
}: {
  cohort: string
  cohortLabel: string
  admissionYear?: number
  context: "targets" | "leftAu"
}) {
  const cohortStartYear = Number(cohort.slice(0, 4))
  if (
    admissionYear === undefined ||
    !Number.isFinite(cohortStartYear) ||
    admissionYear >= cohortStartYear
  ) {
    return null
  }
  const intakeLabel = `AY${admissionYear}-${String(admissionYear + 1).slice(2)}`
  return (
    <Alert variant="warning" role="note">
      <Info />
      <AlertDescription>
        <p>
          {context === "targets"
            ? `Target AUs use the ${cohortLabel} intake. Your PDF starts in ${intakeLabel}, so edit the AUs below if your official Degree Audit shows different ones.`
            : `Programme total uses the ${cohortLabel} intake. Your PDF starts in ${intakeLabel}, so check AU left against your official Degree Audit.`}
        </p>
      </AlertDescription>
    </Alert>
  )
}

export const YEAR_COLUMNS = [
  { key: "core", label: "Core" },
  { key: "majorPe", label: "Major PE" },
  { key: "iccCommonCore", label: "ICC common" },
  { key: "iccProfessional", label: "ICC prof." },
  { key: "iccCareServeLearn", label: "ICC care" },
  { key: "bde", label: "BDE" },
  { key: "uspCore", label: "USP core" },
  { key: "uspPe", label: "USP PE" },
  { key: "taispCore", label: "TAISP core" },
  { key: "taispMpe", label: "TAISP MPE" },
  { key: "nglCore", label: "NGL core" }
] as const

export type YearColumnKey = (typeof YEAR_COLUMNS)[number]["key"]

const hasAu = (value: { au?: number; noPhysicsAu?: number } | undefined) =>
  Boolean(value && ((value.au ?? 0) > 0 || (value.noPhysicsAu ?? 0) > 0))

/** Columns that any year or the total row actually uses for this programme. */
export function applicableYearColumns(
  entry: ProgrammeAuEntry
): YearColumnKey[] {
  return YEAR_COLUMNS.filter(({ key }) => {
    if (hasAu(entry.totals[key])) return true
    return entry.years.some((year) => hasAu(year[key]))
  }).map(({ key }) => key)
}

export const AU_SEGMENTS = [
  { key: "core", label: "Core", swatch: "bg-primary" },
  { key: "majorPe", label: "Major PE", swatch: "bg-muted-foreground" },
  { key: "icc", label: "ICC", swatch: "bg-success" },
  { key: "bde", label: "BDE", swatch: "bg-warning" },
  { key: "scholar", label: "Scholar", swatch: "bg-destructive" }
] as const

export type AuSegmentKey = (typeof AU_SEGMENTS)[number]["key"]

export function minorFitLabel(bde: number): string {
  if (bde >= MINOR_AU_REQUIREMENT) {
    const spare = bde - MINOR_AU_REQUIREMENT
    return spare > 0
      ? `A 15-AU minor fits: ${fmtAu(spare)} AU spare`
      : "A 15-AU minor fits exactly"
  }
  return `A 15-AU minor is ${fmtAu(MINOR_AU_REQUIREMENT - bde)} AU short`
}

export function minorFitShort(bde: number): string {
  if (bde >= MINOR_AU_REQUIREMENT) return "Fits"
  return `Short by ${fmtAu(MINOR_AU_REQUIREMENT - bde)} AU`
}

export function SegmentedAuBar({ summary }: { summary: BucketSummary }) {
  const segments = AU_SEGMENTS.map((segment) => ({
    ...segment,
    value: summary[segment.key]
  }))
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const denominator = Math.max(summary.total, total)

  if (denominator <= 0) return null

  const label = segments
    .filter((segment) => segment.value > 0)
    .map((segment) => `${segment.label} ${fmtAu(segment.value)} AU`)
    .join(", ")

  return (
    <div className="space-y-2">
      <div
        role="img"
        aria-label={`AU breakdown: ${label}`}
        className="bg-muted flex h-3 w-full overflow-hidden rounded-full">
        {segments.map((segment) =>
          segment.value > 0 ? (
            <div
              key={segment.key}
              className={cn("h-full", segment.swatch)}
              style={{ width: `${(segment.value / denominator) * 100}%` }}
            />
          ) : null
        )}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {segments
          .filter((segment) => segment.value > 0)
          .map((segment) => (
            <li key={segment.key} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn("size-3 shrink-0 rounded-full", segment.swatch)}
              />
              <span className="text-muted-foreground">
                {segment.label}{" "}
                <span className="text-foreground tabular-nums">
                  {fmtAu(segment.value)}
                </span>
              </span>
            </li>
          ))}
      </ul>
    </div>
  )
}

export function bucketSubLabels(
  values: { label: string; value: number }[]
): string {
  return values
    .filter((item) => item.value > 0)
    .map((item) => `${item.label} ${fmtAu(item.value)}`)
    .join(", ")
}

/** "Common 14, Prof 17, Care 3" */
export const iccDetail = (
  totals: ProgrammeAuEntry["totals"],
  opts?: { noPhysics?: boolean }
) =>
  bucketSubLabels([
    { label: "Common", value: resolveAu(totals.iccCommonCore, opts) },
    { label: "Prof", value: resolveAu(totals.iccProfessional, opts) },
    { label: "Care", value: resolveAu(totals.iccCareServeLearn, opts) }
  ])

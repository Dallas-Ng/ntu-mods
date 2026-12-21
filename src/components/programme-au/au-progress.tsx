"use client"

import { useMemo, useRef, useState } from "react"
import { FileUp, Lock, Upload } from "lucide-react"

import {
  isExpectedTranscriptError,
  readTranscriptPdf,
  summariseModBuckets
} from "@/lib/fgo"
import type { ParsedTranscript } from "@/lib/fgo"
import {
  computeBucketTargets,
  getProgrammeAuCohort,
  getProgrammeById,
  matchProgrammeFromDegreeAudit
} from "@/lib/programme-au"
import type { ProgrammeAuEntry } from "@/lib/programme-au"
import { cn } from "@/lib/utils"
import { useAllModules } from "@/hooks/use-all-modules"
import { useHydrated } from "@/hooks/use-hydrated"
import { useTimetable } from "@/hooks/use-timetable"
import { SectionHeading } from "@/components/header"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Switch } from "@/components/ui/switch"
import { TranscriptSource } from "@/components/tools/transcript-source"
import { ProgrammePicker } from "./programme-picker"
import { fmtAu } from "./au-shared"

function ProgressBar({
  label,
  done,
  target,
  note
}: {
  label: string
  done: number
  target: number
  note?: string
}) {
  const pct = target > 0 ? Math.min(100, (done / target) * 100) : 0
  const remaining = Math.max(0, target - done)
  const over = Math.max(0, done - target)
  const complete = target > 0 && done >= target

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-muted-foreground text-xs tabular-nums">
          {fmtAu(done)} / {fmtAu(target)} AU
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.min(done, target)}
        className="bg-muted h-2 w-full overflow-hidden rounded-full">
        <div
          className={cn(
            "h-full rounded-full",
            complete ? "bg-success" : "bg-primary"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-muted-foreground text-xs tabular-nums">
        {target <= 0
          ? "No requirement in this programme."
          : complete
            ? over > 0
              ? `Target met (${fmtAu(over)} AU over)`
              : "Target met"
            : `${fmtAu(remaining)} AU remaining`}
        {note ? ` · ${note}` : ""}
      </p>
    </div>
  )
}

interface AuProgressProps {
  cohort: string
  programmeId: string
  noPhysics: boolean
  onProgrammeChange: (id: string) => void
  onNoPhysicsChange: (value: boolean) => void
}

export function AuProgress({
  cohort,
  programmeId,
  noPhysics,
  onProgrammeChange,
  onNoPhysicsChange
}: AuProgressProps) {
  const input = useRef<HTMLInputElement>(null)
  const hydrated = useHydrated()
  const [parsed, setParsed] = useState<ParsedTranscript | null>(null)
  const [fileName, setFileName] = useState("")
  const [matchedProgramme, setMatchedProgramme] =
    useState<ProgrammeAuEntry | null>(null)
  const [includePlan, setIncludePlan] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState("")

  const { stateTimetable, timetableIndex } = useTimetable()
  const { modules } = useAllModules()

  const programmes = useMemo(
    () => getProgrammeAuCohort(cohort).programmes,
    [cohort]
  )
  const selected = programmeId
    ? getProgrammeById(programmeId, cohort)
    : undefined

  async function load(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      const next = await readTranscriptPdf(file)
      setParsed(next)
      setFileName(file.name)
      if (next.programme) {
        const matched = matchProgrammeFromDegreeAudit(
          programmes,
          next.programme
        )
        setMatchedProgramme(matched ?? null)
        if (matched) onProgrammeChange(matched.id)
      } else {
        setMatchedProgramme(null)
      }
    } catch (e) {
      setError(
        isExpectedTranscriptError(e)
          ? (e as Error).message
          : "Could not read that PDF. Use the official Degree Audit PDF from NTU."
      )
    } finally {
      setBusy(false)
    }
  }

  const planModuleCount = Object.keys(stateTimetable ?? {}).length

  const planProjection = useMemo(() => {
    if (!parsed) return { au: 0, count: 0 }
    const auByCode = new Map(
      modules.map((module) => [
        module.code.toUpperCase(),
        Number(module.au) || 0
      ])
    )
    const seen = new Set(parsed.mods.map((module) => module.code.toUpperCase()))
    let au = 0
    let count = 0
    for (const key of Object.keys(stateTimetable ?? {})) {
      const code = key.toUpperCase()
      const moduleAu = auByCode.get(code)
      if (moduleAu === undefined || moduleAu <= 0) continue
      if (seen.has(code)) continue
      au += moduleAu
      count++
    }
    return { au, count }
  }, [modules, parsed, stateTimetable])

  const targets = selected
    ? computeBucketTargets(selected, { noPhysics })
    : undefined
  const summary = parsed ? summariseModBuckets(parsed.mods) : undefined
  const projectedTotal =
    (summary?.total ?? 0) + (includePlan ? planProjection.au : 0)

  const planNote = !includePlan
    ? undefined
    : planModuleCount === 0
      ? "Your active timetable plan is empty"
      : planProjection.count === 0
        ? `No new modules from Plan ${timetableIndex + 1}`
        : `Includes ${fmtAu(planProjection.au)} AU from Plan ${timetableIndex + 1}`

  return (
    <div className="space-y-5">
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(event) => {
          void load(event.target.files?.[0])
          event.target.value = ""
        }}
      />

      {parsed ? (
        <div className="space-y-2">
          <TranscriptSource
            sample={false}
            fileName={fileName}
            summary={`${parsed.mods.length} module rows read`}
            onUpload={() => input.current?.click()}
          />
          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
      ) : (
        <div
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void load(event.dataTransfer.files[0])
          }}
          className={cn(
            "flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed px-5 py-10 text-center",
            dragging && "border-primary bg-primary-subtle"
          )}>
          <span className="bg-background flex size-14 items-center justify-center rounded-full">
            <FileUp className="text-muted-foreground size-6" />
          </span>
          <div className="space-y-1.5">
            <SectionHeading as="h3">
              {busy
                ? "Reading your Degree Audit..."
                : "Upload your NTU Degree Audit"}
            </SectionHeading>
            <p className="text-muted-foreground mx-auto max-w-md text-sm leading-relaxed">
              Drop a PDF of your Degree Audit to see how many AU count towards
              each requirement for your programme.
            </p>
          </div>
          <Button
            type="button"
            disabled={busy || !hydrated}
            onClick={() => input.current?.click()}>
            <Upload />
            Choose PDF
          </Button>
          <p className="text-muted-foreground max-w-md text-xs leading-relaxed">
            <Lock className="mr-1.5 inline size-3 align-[-2px]" />
            Your Degree Audit PDF is read in your browser and never uploaded.
          </p>
          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
      )}

      <div className="space-y-3">
        <ProgrammePicker
          cohort={cohort}
          value={programmeId}
          onChange={onProgrammeChange}
          label="Programme"
        />
        {parsed?.programme && (
          <p className="text-muted-foreground text-xs leading-relaxed">
            {matchedProgramme && matchedProgramme.id === programmeId
              ? `Matched from your Degree Audit: ${parsed.programme}.`
              : `Your Degree Audit lists ${parsed.programme}. Pick the matching programme above if the auto-match is wrong.`}
          </p>
        )}
        {selected?.flags.hasPhysicsOption && (
          <div className="flex items-center justify-between gap-4">
            <label
              htmlFor="au-progress-no-physics"
              className="text-sm font-medium">
              No A-Level Physics (PH1012)
            </label>
            <Switch
              id="au-progress-no-physics"
              checked={noPhysics}
              onCheckedChange={onNoPhysicsChange}
            />
          </div>
        )}
      </div>

      {parsed && parsed.format !== "degree_audit" && (
        <Alert variant="warning" role="note">
          <AlertTitle>Not a Degree Audit PDF</AlertTitle>
          <AlertDescription>
            This looks like a transcript rather than a Degree Audit, so course
            group progress may be incomplete.
          </AlertDescription>
        </Alert>
      )}

      {!parsed ? (
        selected ? (
          <div className={cn(cardVariants(), "space-y-1 p-5 text-sm")}>
            <p className="font-medium">{selected.name}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Upload your Degree Audit above to see your progress against this
              programme's {fmtAu(targets?.total ?? 0)} AU total.
            </p>
          </div>
        ) : (
          <div
            className={cn(cardVariants(), "text-muted-foreground p-5 text-sm")}>
            Upload your Degree Audit above to see your progress against a
            programme.
          </div>
        )
      ) : selected && targets && summary ? (
        <div className="space-y-4">
          <div className={cn(cardVariants(), "space-y-5 p-5")}>
            <div className="space-y-1">
              <SectionHeading as="h3">{selected.name}</SectionHeading>
              <p className="text-muted-foreground text-xs">
                {selected.durationYears} years · {fmtAu(targets.total)} AU
                requirement
              </p>
            </div>

            <div className="space-y-4">
              <ProgressBar
                label="Core"
                done={summary.core}
                target={targets.core}
              />
              <ProgressBar
                label="Major PE"
                done={summary.majorPe}
                target={targets.majorPe}
              />
              <ProgressBar
                label="ICC"
                done={summary.icc}
                target={targets.icc}
              />
              <ProgressBar
                label="BDE"
                done={summary.bde}
                target={targets.bde}
              />
              <ProgressBar
                label="Total"
                done={projectedTotal}
                target={targets.total}
                note={planNote}
              />
            </div>

            {summary.other > 0 && (
              <p className="text-muted-foreground text-xs leading-relaxed">
                Total includes {fmtAu(summary.other)} AU from other modules on
                your Degree Audit.
              </p>
            )}
          </div>

          <div
            className={cn(
              cardVariants(),
              "flex items-start justify-between gap-4 p-4"
            )}>
            <div className="space-y-0.5">
              <label
                htmlFor="au-include-plan"
                className="text-sm leading-none font-medium">
                Include active timetable plan
              </label>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Adds modules from Plan {timetableIndex + 1} that are not already
                on your Degree Audit to the projected total.
              </p>
              {includePlan && planModuleCount === 0 && (
                <p className="text-muted-foreground text-xs">
                  Your active timetable plan has no modules yet.
                </p>
              )}
            </div>
            <Switch
              id="au-include-plan"
              checked={includePlan}
              onCheckedChange={setIncludePlan}
            />
          </div>
        </div>
      ) : (
        <div
          className={cn(cardVariants(), "text-muted-foreground p-5 text-sm")}>
          Pick your programme above to see progress against its AU requirements.
        </div>
      )}
    </div>
  )
}

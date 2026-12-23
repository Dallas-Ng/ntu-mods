"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Pencil } from "lucide-react"

import { reportError, track } from "@/lib/analytics"
import { resolveAuTargets, type AuTargets } from "@/lib/au-targets"
import {
  EMPTY_DROP_MESSAGE,
  emptyDropProps,
  isExpectedTranscriptError,
  readTranscriptPdf,
  summariseModBuckets,
  transcriptErrorProps,
  type TranscriptDrop
} from "@/lib/fgo"
import type { ParsedTranscript } from "@/lib/fgo"
import {
  computeBucketTargets,
  formatProgrammeDisplayName,
  getLatestProgrammeAuCohort,
  getProgrammeAuCohort,
  getProgrammeById,
  matchProgrammeFromDegreeAudit,
  readSavedProgrammeSelection,
  saveProgrammeSelection
} from "@/lib/programme-au"
import type { ProgrammeAuEntry } from "@/lib/programme-au"
import {
  clearSessionTranscript,
  readSessionTranscript,
  saveSessionTranscript
} from "@/lib/transcript-session"
import { cn } from "@/lib/utils"
import { useAllModules } from "@/hooks/use-all-modules"
import { useTimetable } from "@/hooks/use-timetable"
import { SectionHeading } from "@/components/header"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { TextLink } from "@/components/ui/text-link"
import { RelatedTools } from "@/components/tools/related-tools"
import { TranscriptDropzone } from "@/components/tools/transcript-dropzone"
import { TranscriptSource } from "@/components/tools/transcript-source"
import { ProgrammePicker } from "./programme-picker"
import { AuTargetEditor } from "./au-target-editor"
import { DetectedProgrammeNote, fmtAu, OlderIntakeNotice } from "./au-shared"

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
        className="bg-background h-2 w-full overflow-hidden rounded-full">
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
        {note ? `, ${note}` : ""}
      </p>
    </div>
  )
}

interface AuProgressProps {
  cohort?: string
  programmeId?: string
  noPhysics?: boolean
}

export default function AuProgress({
  cohort: initialCohort,
  programmeId: initialProgrammeId,
  noPhysics: initialNoPhysics
}: AuProgressProps = {}) {
  const input = useRef<HTMLInputElement>(null)
  // Uploads tried since the page opened, to see whether students retry.
  const attempts = useRef(0)
  const [cohort, setCohort] = useState(
    () => initialCohort ?? getLatestProgrammeAuCohort().cohort
  )
  const [programmeId, setProgrammeId] = useState(initialProgrammeId ?? "")
  const [noPhysics, setNoPhysics] = useState(Boolean(initialNoPhysics))
  const [parsed, setParsed] = useState<ParsedTranscript | null>(null)
  const [fileName, setFileName] = useState("")
  const [matchedProgramme, setMatchedProgramme] =
    useState<ProgrammeAuEntry | null>(null)
  const [editedAu, setEditedAu] = useState<AuTargets>()
  const [editingAu, setEditingAu] = useState(false)
  const [includePlan, setIncludePlan] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const { stateTimetable, timetableIndex } = useTimetable()
  const { modules } = useAllModules()

  const cohortFile = useMemo(() => getProgrammeAuCohort(cohort), [cohort])
  const programmes = cohortFile.programmes
  const selected = programmeId
    ? getProgrammeById(programmeId, cohort)
    : undefined

  const persistProgramme = (
    nextCohort: string,
    entry: ProgrammeAuEntry,
    nextNoPhysics: boolean
  ) => {
    const effectiveNoPhysics = Boolean(
      nextNoPhysics && entry.flags.hasPhysicsOption
    )
    saveProgrammeSelection({
      cohort: nextCohort,
      id: entry.id,
      ...(effectiveNoPhysics ? { noPhysics: true } : {}),
      name: formatProgrammeDisplayName(entry),
      totalAu: computeBucketTargets(entry, {
        noPhysics: effectiveNoPhysics
      }).total,
      durationYears: entry.durationYears
    })
  }

  useEffect(() => {
    let effectiveCohort = cohort
    let hasSaved = false
    const saved = readSavedProgrammeSelection()
    if (saved) {
      const entry = getProgrammeById(saved.id, saved.cohort)
      if (entry) {
        hasSaved = true
        effectiveCohort = getProgrammeAuCohort(saved.cohort).cohort
        setCohort(effectiveCohort)
        setProgrammeId(entry.id)
        setNoPhysics(Boolean(saved.noPhysics && entry.flags.hasPhysicsOption))
      }
    }

    const cached = readSessionTranscript()
    if (!cached) return
    setParsed(cached.parsed)
    setFileName(cached.fileName)
    setEditedAu(cached.editedAu)
    if (cached.parsed.programme) {
      const matched = matchProgrammeFromDegreeAudit(
        getProgrammeAuCohort(effectiveCohort).programmes,
        cached.parsed.programme
      )
      setMatchedProgramme(matched ?? null)
      if (matched && !hasSaved) {
        setProgrammeId(matched.id)
        setNoPhysics(false)
        persistProgramme(effectiveCohort, matched, false)
      }
    }
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  /** Set or drop the typed-in AUs, kept with the PDF for the other tools. */
  const changeEditedAu = (next: AuTargets | undefined) => {
    setEditedAu(next)
    setEditingAu(false)
    if (parsed) saveSessionTranscript(fileName, parsed, next)
  }

  const selectProgramme = (id: string) => {
    changeEditedAu(undefined)
    const entry = programmes.find((item) => item.id === id)
    setProgrammeId(id)
    setNoPhysics(false)
    if (entry) persistProgramme(cohort, entry, false)
  }

  const clearProgramme = () => {
    changeEditedAu(undefined)
    setProgrammeId("")
    setNoPhysics(false)
    saveProgrammeSelection(null)
  }

  const changeNoPhysics = (next: boolean) => {
    changeEditedAu(undefined)
    setNoPhysics(next)
    if (selected) {
      persistProgramme(cohort, selected, next)
    }
  }

  /** Returns whether the PDF's programme matched a published one. */
  function applyParsed(next: ParsedTranscript, name: string) {
    setParsed(next)
    setFileName(name)
    setEditedAu(undefined)
    setEditingAu(false)
    const matched = next.programme
      ? matchProgrammeFromDegreeAudit(programmes, next.programme)
      : undefined
    setMatchedProgramme(matched ?? null)
    if (matched && !programmeId) {
      setProgrammeId(matched.id)
      setNoPhysics(false)
      persistProgramme(cohort, matched, false)
    }
    return Boolean(matched)
  }

  async function load(file: File | undefined, drop?: TranscriptDrop) {
    if (!file && !drop) return
    const attempt = ++attempts.current
    if (!file) {
      if (drop)
        track("degree_audit_upload_failed", {
          ...emptyDropProps(drop),
          attempt
        })
      setError(EMPTY_DROP_MESSAGE)
      return
    }
    setBusy(true)
    setError("")
    try {
      const next = await readTranscriptPdf(file)
      saveSessionTranscript(file.name, next)
      const programmeMatched = applyParsed(next, file.name)
      // Counts and flags only: never the programme, module codes or grades.
      track("degree_audit_transcript_loaded", {
        attempt,
        format: next.format ?? "transcript",
        modules: next.mods.length,
        required_au_read: Boolean(next.requiredAu),
        programme_matched: programmeMatched
      })
    } catch (e) {
      const props = { ...transcriptErrorProps(e, file, drop), attempt }
      if (!isExpectedTranscriptError(e)) {
        reportError("transcript_upload", e, {
          tool: "degree_audit",
          ...props
        })
      }
      track("degree_audit_upload_failed", props)
      setError(
        isExpectedTranscriptError(e)
          ? (e as Error).message
          : "Could not read that PDF. Use the official Degree Audit or transcript PDF from NTU."
      )
    } finally {
      setBusy(false)
    }
  }

  function clearUploaded() {
    setParsed(null)
    setFileName("")
    setMatchedProgramme(null)
    setEditedAu(undefined)
    setEditingAu(false)
    setIncludePlan(false)
    setError("")
    clearSessionTranscript()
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

  const programmeTargets = selected
    ? computeBucketTargets(selected, { noPhysics })
    : undefined
  const unedited = resolveAuTargets({
    stated: parsed?.requiredAu,
    programme: programmeTargets,
    statedProgrammeId: matchedProgramme?.id,
    selectedProgrammeId: selected?.id
  })
  const resolved = editedAu
    ? { targets: editedAu, source: "edited" as const }
    : unedited
  const targets = resolved?.targets
  const summary = parsed ? summariseModBuckets(parsed.mods) : undefined
  const projectedTotal =
    (summary?.total ?? 0) + (includePlan ? planProjection.au : 0)
  const isTranscript = parsed?.format === "transcript"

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
            format={parsed.format}
            summary={`${parsed.mods.length} module rows read`}
            onUpload={() => input.current?.click()}
            onClear={clearUploaded}
            notice={
              isTranscript
                ? {
                    title:
                      "Upload a Degree Audit PDF for the full AU breakdown",
                    body: (
                      <>
                        Transcripts only show total AUs. You can also use this
                        file in{" "}
                        <TextLink
                          href="/tools/cgpa-planner"
                          className="text-current underline">
                          CGPA Planner
                        </TextLink>{" "}
                        or{" "}
                        <TextLink
                          href="/tools/fgo-optimiser"
                          className="text-current underline">
                          FGO Optimiser
                        </TextLink>
                        .
                      </>
                    )
                  }
                : undefined
            }
          />
          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
      ) : (
        <TranscriptDropzone
          busy={busy}
          error={error}
          onFile={(file, drop) => void load(file, drop)}
          onChoose={() => input.current?.click()}
          description="Drop a Degree Audit PDF (recommended) or official transcript."
        />
      )}

      <div className="space-y-3">
        <ProgrammePicker
          cohort={cohort}
          value={programmeId}
          onChange={selectProgramme}
          onClear={clearProgramme}
          label="Programme"
        />
        <DetectedProgrammeNote
          programme={parsed?.programme}
          format={parsed?.format}
          matched={Boolean(
            matchedProgramme && matchedProgramme.id === programmeId
          )}
        />
        {selected?.flags.hasPhysicsOption &&
          unedited?.source !== "degree_audit" && (
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="au-progress-no-physics"
                className="text-sm font-medium">
                No A-Level Physics (PH1012)
              </label>
              <Switch
                id="au-progress-no-physics"
                checked={noPhysics}
                onCheckedChange={changeNoPhysics}
              />
            </div>
          )}
      </div>

      {!parsed ? (
        selected ? (
          <div className={cn(cardVariants(), "space-y-1 p-5 text-sm")}>
            <p className="font-medium">{selected.name}</p>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Upload your Degree Audit or transcript above to see your progress
              against this programme's {fmtAu(programmeTargets?.total ?? 0)} AU
              total.
            </p>
          </div>
        ) : (
          <div
            className={cn(cardVariants(), "text-muted-foreground p-5 text-sm")}>
            Upload your Degree Audit or transcript above to see your progress
            against a programme.
          </div>
        )
      ) : resolved && targets && summary ? (
        <div className="space-y-4">
          {resolved.source === "programme" && (
            <OlderIntakeNotice
              cohort={cohort}
              cohortLabel={cohortFile.label}
              admissionYear={parsed.admissionYear}
              context="targets"
            />
          )}
          <div className={cn(cardVariants(), "space-y-5 p-5")}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <SectionHeading as="h3">
                  {selected?.name ?? parsed.programme ?? "Your degree"}
                </SectionHeading>
                <p className="text-muted-foreground text-xs">
                  {fmtAu(targets.total)} AU required,{" "}
                  {resolved.source === "edited"
                    ? "edited by you"
                    : resolved.source === "degree_audit"
                      ? "from your Degree Audit"
                      : `${cohortFile.label} intake`}
                </p>
              </div>
              {!editingAu && (
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-background shrink-0"
                  onClick={() => setEditingAu(true)}>
                  <Pencil />
                  Edit AUs
                </Button>
              )}
            </div>

            {editingAu ? (
              <AuTargetEditor
                targets={targets}
                totalOnly={isTranscript}
                onSave={(next) => {
                  changeEditedAu(next)
                  track("degree_audit_au_edited", { total_only: isTranscript })
                }}
                onCancel={() => setEditingAu(false)}
                onReset={editedAu ? () => changeEditedAu(undefined) : undefined}
              />
            ) : isTranscript ? (
              <div className="space-y-1.5">
                <ProgressBar
                  label="Total completed AUs"
                  done={projectedTotal}
                  target={targets.total}
                  note={planNote}
                />
                {summary.inProgress > 0 && (
                  <p className="text-muted-foreground text-xs tabular-nums">
                    + {fmtAu(summary.inProgress)} AU in progress
                  </p>
                )}
              </div>
            ) : (
              <>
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

                {summary.inProgress > 0 && (
                  <p className="text-muted-foreground text-xs tabular-nums">
                    + {fmtAu(summary.inProgress)} AU in progress
                  </p>
                )}

                {summary.other > 0 && (
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    Total includes {fmtAu(summary.other)} AU from other modules
                    on your Degree Audit.
                  </p>
                )}
              </>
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
      ) : isTranscript && summary ? (
        <div className={cn(cardVariants(), "space-y-1 p-5")}>
          <p className="text-muted-foreground text-xs">Total completed AUs</p>
          <p className="text-base font-semibold tabular-nums">
            {fmtAu(summary.total)} AU
          </p>
          {summary.inProgress > 0 && (
            <p className="text-muted-foreground text-xs tabular-nums">
              + {fmtAu(summary.inProgress)} AU in progress
            </p>
          )}
          <p className="text-muted-foreground text-xs leading-relaxed">
            Pick your programme above to see progress against its AU
            requirements.
          </p>
        </div>
      ) : (
        <div
          className={cn(cardVariants(), "text-muted-foreground p-5 text-sm")}>
          Pick your programme above to see progress against its AU requirements.
        </div>
      )}

      <RelatedTools
        tools={[
          "/tools/cgpa-planner",
          "/tools/fgo-optimiser",
          "/tools/au-requirements"
        ]}
      />
    </div>
  )
}

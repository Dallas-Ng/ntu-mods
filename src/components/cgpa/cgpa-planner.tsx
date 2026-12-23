"use client"

import { useEffect, useRef, useState } from "react"

import { reportError, track as trackEvent } from "@/lib/analytics"
import { resolveAuTargets, type AuTargets } from "@/lib/au-targets"
import type { EventSuffix } from "@/lib/analytics-events"
import {
  classFor,
  gradedTotals,
  gradeFor,
  planBands,
  projectedCgpa,
  type BandResult,
  SAMPLE_GRADES,
  STATUS_TEXT
} from "@/lib/cgpa"
import {
  EMPTY_DROP_MESSAGE,
  emptyDropProps,
  isExpectedTranscriptError,
  readTranscriptPdf,
  summariseModBuckets,
  transcriptErrorProps,
  type ParsedTranscript,
  type TranscriptDrop
} from "@/lib/fgo"
import {
  computeBucketTargets,
  formatProgrammeDisplayName,
  getLatestProgrammeAuCohort,
  getProgrammeAuCohort,
  getProgrammeById,
  matchProgrammeFromDegreeAudit,
  readSavedProgrammeSelection,
  saveProgrammeSelection,
  type ProgrammeAuEntry
} from "@/lib/programme-au"
import { shareTranscript } from "@/lib/transcript-share"
import {
  clearSessionTranscript,
  readSessionTranscript,
  saveSessionTranscript
} from "@/lib/transcript-session"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  DetectedProgrammeNote,
  OlderIntakeNotice
} from "@/components/programme-au/au-shared"
import { ProgrammePicker } from "@/components/programme-au/programme-picker"
import { RelatedTools } from "@/components/tools/related-tools"
import { ToolSteps } from "@/components/tools/tool-steps"
import { TranscriptDropzone } from "@/components/tools/transcript-dropzone"
import { TranscriptSource } from "@/components/tools/transcript-source"

// Events carry flags only: never grades or AU.
const track = (event: EventSuffix<"cgpa_">, props?: Record<string, unknown>) =>
  trackEvent(`cgpa_${event}`, props)

const fmt = (n: number) => n.toFixed(2)

// Letters marked under the scale, positioned by grade points from D (1) to A (5).
const SCALE = [
  ["D", 1],
  ["C", 2],
  ["B-", 3],
  ["B", 3.5],
  ["B+", 4],
  ["A-", 4.5],
  ["A", 5]
] as const
const pct = (gp: number) => `${((Math.max(1, Math.min(5, gp)) - 1) / 4) * 100}%`

const STATUS_DOT = {
  secured: "bg-success",
  possible: "bg-primary",
  "out of reach": "bg-muted-foreground"
} as const

// Concave corners that blend the sliding tab "head" into the panel below.
const CURVE_LEFT =
  "radial-gradient(circle at 0 0, transparent 1rem, hsl(var(--muted)) calc(1rem + 0.5px))"
const CURVE_RIGHT =
  "radial-gradient(circle at 100% 0, transparent 1rem, hsl(var(--muted)) calc(1rem + 0.5px))"

function Field({
  id,
  label,
  hint,
  value,
  step,
  onChange,
  prompt
}: {
  id: string
  label: string
  hint: string
  value: string
  step: string
  onChange: (v: string) => void
  /**
   * Replaces the hint, in the accent colour, while this field still needs
   * input.
   */
  prompt?: string
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn("bg-background", prompt && "ring-primary ring-2")}
      />
      <p
        className={cn(
          "text-xs",
          prompt ? "text-primary font-medium" : "text-muted-foreground"
        )}>
        {prompt ?? hint}
      </p>
    </div>
  )
}

interface PlannerSource {
  sample: boolean
  name: string
  format?: ParsedTranscript["format"]
  programme?: string
  admissionYear?: number
  /** The uploaded PDF, kept so a programme change can update the session. */
  parsed?: ParsedTranscript
  /** Programme matched from the PDF. */
  programmeId?: string
  /** AUs the student typed in on the Degree Audit Checker. */
  editedAu?: AuTargets
}

/** Required AUs: typed in, then stated in the PDF, then the programme's own. */
const requiredAu = (
  source: PlannerSource | undefined,
  programme: ProgrammeAuEntry | null,
  noPhysics: boolean
) =>
  resolveAuTargets({
    edited: source?.editedAu,
    stated: source?.parsed?.requiredAu,
    programme: programme
      ? computeBucketTargets(programme, { noPhysics })
      : undefined,
    statedProgrammeId: source?.programmeId,
    selectedProgrammeId: programme?.id
  })

const leftAuForProgramme = (totalAu: number, doneAu: string) => {
  const done = doneAu.trim()
  if (!done) return String(Math.max(0, totalAu))
  const doneValue = Number(done)
  if (!Number.isFinite(doneValue)) return String(Math.max(0, totalAu))
  return String(Math.max(0, totalAu - doneValue))
}

const CgpaPlanner = () => {
  const input = useRef<HTMLInputElement>(null)
  // Uploads tried since the page opened, to see whether students retry.
  const attempts = useRef(0)
  const [cgpa, setCgpa] = useState("")
  const [doneAu, setDoneAu] = useState("")
  const [earnedAu, setEarnedAu] = useState<number | null>(null)
  const [leftAu, setLeftAu] = useState("")
  const leftAuAutoFilled = useRef(true)
  const [goal, setGoal] = useState("")
  const [whatIf, setWhatIf] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [share, setShare] = useState(false)
  const [source, setSource] = useState<PlannerSource>()
  const [programme, setProgramme] = useState<ProgrammeAuEntry | null>(null)
  const [programmeCohort, setProgrammeCohort] = useState(
    getLatestProgrammeAuCohort().cohort
  )
  const [noPhysics, setNoPhysics] = useState(false)

  const cohortFile = getProgrammeAuCohort(programmeCohort)
  const programmeTotalAu = programme
    ? computeBucketTargets(programme, { noPhysics }).total
    : 0
  const required = requiredAu(source, programme, noPhysics)

  /** Typed-in AUs belong to one programme, so a new choice drops them. */
  function dropEditedAu() {
    if (!source?.editedAu) return source
    const next = { ...source, editedAu: undefined }
    setSource(next)
    if (next.parsed) saveSessionTranscript(next.name, next.parsed)
    return next
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const queryProgramme = params.get("programme")
    const queryCohort = params.get("cohort") ?? undefined
    const queryNoPhysics = params.get("noPhysics") === "1"

    let entry: ProgrammeAuEntry | undefined
    let cohort = getLatestProgrammeAuCohort().cohort
    let savedNoPhysics = false

    if (queryProgramme) {
      cohort = getProgrammeAuCohort(queryCohort).cohort
      entry = getProgrammeById(queryProgramme, cohort)
      if (entry) {
        savedNoPhysics = Boolean(
          queryNoPhysics && entry.flags?.hasPhysicsOption
        )
      }
    }

    if (!entry) {
      const saved = readSavedProgrammeSelection()
      if (saved) {
        cohort = getProgrammeAuCohort(saved.cohort).cohort
        entry = getProgrammeById(saved.id, cohort)
        if (entry) {
          savedNoPhysics = Boolean(
            saved.noPhysics && entry.flags?.hasPhysicsOption
          )
        }
      }
    }

    if (entry) {
      setProgramme(entry)
      setProgrammeCohort(cohort)
      setNoPhysics(savedNoPhysics)
      leftAuAutoFilled.current = true
      setLeftAu(
        leftAuForProgramme(
          computeBucketTargets(entry, { noPhysics: savedNoPhysics }).total,
          ""
        )
      )
    }

    const cached = readSessionTranscript()
    if (!cached) return
    try {
      applyParsed(cached.parsed, cached.fileName, {
        programme: entry ?? null,
        cohort,
        noPhysics: savedNoPhysics,
        preserveProgramme: Boolean(entry),
        editedAu: cached.editedAu,
        focusLeft: false
      })
    } catch {
      // Ignore a cached PDF with no usable modules.
    }
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])

  function selectProgramme(
    entry: ProgrammeAuEntry,
    options?: {
      cohort?: string
      noPhysics?: boolean
      doneAu?: string
      persist?: boolean
      source?: PlannerSource
    }
  ) {
    const nextCohort = options?.cohort ?? programmeCohort
    const nextNoPhysics = Boolean(
      options?.noPhysics && entry.flags?.hasPhysicsOption
    )
    const totalAu = computeBucketTargets(entry, {
      noPhysics: nextNoPhysics
    }).total
    const baseDone =
      options?.doneAu ?? (earnedAu !== null ? String(earnedAu) : doneAu)
    setProgramme(entry)
    setProgrammeCohort(nextCohort)
    setNoPhysics(nextNoPhysics)
    leftAuAutoFilled.current = true
    const total =
      requiredAu(options?.source ?? dropEditedAu(), entry, nextNoPhysics)
        ?.targets.total ?? totalAu
    setLeftAu(leftAuForProgramme(total, baseDone))
    if (options?.persist !== false) {
      saveProgrammeSelection({
        cohort: nextCohort,
        id: entry.id,
        ...(nextNoPhysics ? { noPhysics: true } : {}),
        name: formatProgrammeDisplayName(entry),
        totalAu,
        durationYears: entry.durationYears
      })
    }
  }

  function clearProgramme() {
    const nextSource = dropEditedAu()
    if (programme && required) {
      const baseDone = earnedAu !== null ? String(earnedAu) : doneAu
      const derived = leftAuForProgramme(required.targets.total, baseDone)
      if (leftAu === derived) {
        const stated = requiredAu(nextSource, null, false)
        leftAuAutoFilled.current = true
        setLeftAu(
          stated ? leftAuForProgramme(stated.targets.total, baseDone) : ""
        )
      }
    }
    setProgramme(null)
    setNoPhysics(false)
    saveProgrammeSelection(null)
  }

  function handleDoneAuChange(value: string) {
    setDoneAu(value)
    setEarnedAu(null)
    if (required && leftAuAutoFilled.current) {
      setLeftAu(leftAuForProgramme(required.targets.total, value))
    }
  }

  function handleLeftAuChange(value: string) {
    leftAuAutoFilled.current = false
    setLeftAu(value)
  }

  function handleNoPhysicsChange(checked: boolean) {
    if (!programme?.flags?.hasPhysicsOption) return
    const nextNoPhysics = checked && programme.flags.hasPhysicsOption
    const totalAu = computeBucketTargets(programme, {
      noPhysics: nextNoPhysics
    }).total
    const baseDone = earnedAu !== null ? String(earnedAu) : doneAu
    setNoPhysics(nextNoPhysics)
    leftAuAutoFilled.current = true
    const total =
      requiredAu(dropEditedAu(), programme, nextNoPhysics)?.targets.total ??
      totalAu
    setLeftAu(leftAuForProgramme(total, baseDone))
    saveProgrammeSelection({
      cohort: programmeCohort,
      id: programme.id,
      ...(nextNoPhysics ? { noPhysics: true } : {}),
      name: formatProgrammeDisplayName(programme),
      totalAu,
      durationYears: programme.durationYears
    })
  }

  function applyParsed(
    parsed: ParsedTranscript,
    fileName: string,
    context?: {
      programme: ProgrammeAuEntry | null
      cohort: string
      noPhysics: boolean
      preserveProgramme?: boolean
      focusLeft?: boolean
      editedAu?: AuTargets
    }
  ) {
    const { mods } = parsed
    const { points, au } = gradedTotals(mods)
    if (au === 0) throw new Error("no modules found")
    const done = String(au)
    const earned = summariseModBuckets(mods).total
    const earnedStr = String(earned)
    const activeCohort = context?.cohort ?? programmeCohort
    const fallbackProgramme =
      context !== undefined ? context.programme : programme
    const fallbackNoPhysics = context?.noPhysics ?? noPhysics
    const preserveProgramme =
      context?.preserveProgramme ?? Boolean(fallbackProgramme)
    setCgpa(fmt(points / au))
    setDoneAu(done)
    setEarnedAu(earned)
    const detected = parsed.programme
      ? matchProgrammeFromDegreeAudit(
          getProgrammeAuCohort(activeCohort).programmes,
          parsed.programme
        )
      : undefined
    const nextSource: PlannerSource = {
      sample: false,
      name: fileName,
      format: parsed.format,
      programme: parsed.programme,
      admissionYear: parsed.admissionYear,
      parsed,
      programmeId: detected?.id,
      editedAu: context?.editedAu
    }
    setSource(nextSource)
    const matched = preserveProgramme ? undefined : detected
    const total = requiredAu(nextSource, fallbackProgramme, fallbackNoPhysics)
      ?.targets.total
    if (matched) {
      selectProgramme(matched, {
        cohort: activeCohort,
        noPhysics: false,
        doneAu: earnedStr,
        source: nextSource
      })
    } else if (total !== undefined) {
      if (leftAuAutoFilled.current) {
        setLeftAu(leftAuForProgramme(total, earnedStr))
      }
    } else if (context?.focusLeft !== false) {
      // No programme match, so the transcript cannot say how many AU are left.
      setTimeout(() => document.getElementById("left")?.focus(), 0)
    }
    return { mods }
  }

  async function load(file: File | undefined, drop?: TranscriptDrop) {
    if (!file && !drop) return
    const attempt = ++attempts.current
    if (!file) {
      if (drop) track("upload_failed", { ...emptyDropProps(drop), attempt })
      setError(EMPTY_DROP_MESSAGE)
      return
    }
    setBusy(true)
    setError("")
    try {
      const parsed = await readTranscriptPdf(file)
      const { mods } = applyParsed(parsed, file.name)
      saveSessionTranscript(file.name, parsed)
      track("transcript_loaded", {
        attempt,
        format: parsed.format ?? "transcript"
      })
      if (share) shareTranscript("cgpa", mods)
    } catch (e) {
      const props = { ...transcriptErrorProps(e, file, drop), attempt }
      if (!isExpectedTranscriptError(e)) {
        reportError("transcript_upload", e, {
          tool: "cgpa",
          ...props
        })
      }
      track("upload_failed", props)
      setError(
        isExpectedTranscriptError(e)
          ? `${(e as Error).message} You can also type your CGPA below.`
          : "Could not read that PDF. Use the official transcript from the NTU Self-Help Transcript System, a Degree Audit PDF, or type your CGPA."
      )
    } finally {
      setBusy(false)
    }
  }

  const leftMissing = cgpa !== "" && doneAu !== "" && leftAu === ""
  const c = Number(cgpa)
  const d = Number(doneAu)
  const r = Number(leftAu)
  const valid =
    cgpa !== "" && c >= 0 && c <= 5 && d > 0 && leftAu !== "" && r > 0
  // Lowest class first, so goals climb left to right like the slider.
  const bands = valid ? planBands(c, d, r).reverse() : []
  const active: BandResult | undefined =
    bands.find((b) => b.label === goal) ??
    // Default to the highest class still within reach.
    bands.findLast((b) => b.status === "possible") ??
    bands[bands.length - 1]
  // Grades sit 0.5 apart, so the slider snaps to them. Until it is touched,
  // assume the student keeps their current pace.
  const avg = whatIf ?? Math.min(5, Math.max(1, Math.round(c * 2) / 2))
  const activeIdx = active ? bands.indexOf(active) : 0
  const final = valid ? projectedCgpa(c, d, r, avg) : 0
  const finalClass = classFor(final)

  return (
    <div className="space-y-6">
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          void load(e.target.files?.[0])
          e.target.value = ""
        }}
      />

      {source ? (
        <>
          <TranscriptSource
            sample={source.sample}
            fileName={source.name}
            format={source.sample ? undefined : source.format}
            summary="CGPA and AU filled in below"
            onUpload={() => input.current?.click()}
            onClear={() => {
              clearSessionTranscript()
              setSource(undefined)
              setCgpa("")
              setDoneAu("")
              setEarnedAu(null)
              leftAuAutoFilled.current = true
              setLeftAu(programme ? String(programmeTotalAu) : "")
              setError("")
            }}
          />
          {error && <p className="text-destructive text-sm">{error}</p>}
        </>
      ) : (
        <TranscriptDropzone
          busy={busy}
          error={error}
          share={share}
          onShareChange={setShare}
          onFile={(f, drop) => void load(f, drop)}
          onChoose={() => input.current?.click()}
          onSample={() => {
            setSource({ sample: true, name: "Sample data" })
            setCgpa(String(SAMPLE_GRADES.cgpa))
            setDoneAu(String(SAMPLE_GRADES.doneAu))
            setEarnedAu(null)
            leftAuAutoFilled.current = true
            setLeftAu(
              programme
                ? leftAuForProgramme(
                    computeBucketTargets(programme, { noPhysics }).total,
                    String(SAMPLE_GRADES.doneAu)
                  )
                : String(SAMPLE_GRADES.leftAu)
            )
            setError("")
            track("sample_loaded")
          }}
          onLinkClick={() => track("transcript_link_clicked")}
          description="Drop a Degree Audit or transcript PDF to pre-fill below, or type it yourself."
        />
      )}

      <section className={cn(cardVariants(), "space-y-5 p-5")}>
        <h2 className="text-sm font-medium">Your grades so far</h2>
        <div className="space-y-2">
          <ProgrammePicker
            cohort={programmeCohort}
            value={programme?.id ?? ""}
            onChange={(id) => {
              const entry = getProgrammeById(id, programmeCohort)
              if (entry) selectProgramme(entry)
            }}
            onClear={clearProgramme}
            label="Programme (optional)"
            placeholder="Select your programme to estimate AU left"
          />
          {!programme && (
            <DetectedProgrammeNote
              programme={source?.programme}
              format={source?.format}
            />
          )}
          {required && (
            <div className="space-y-2">
              <p className="text-muted-foreground text-xs">
                {programme
                  ? formatProgrammeDisplayName(programme)
                  : "Your degree"}
                : {required.targets.total} AU total (
                {required.source === "edited"
                  ? "edited by you"
                  : required.source === "degree_audit"
                    ? "from your Degree Audit"
                    : `${cohortFile.label} intake`}
                ). AU left is estimated from AU done. Adjust it if pass/fail AUs
                such as internship or ICC reduce your remaining graded AUs.
              </p>
              {required.source === "programme" && (
                <OlderIntakeNotice
                  cohort={programmeCohort}
                  cohortLabel={cohortFile.label}
                  admissionYear={source?.admissionYear}
                  context="leftAu"
                />
              )}
              {programme?.flags?.hasPhysicsOption &&
                required.source === "programme" && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs">
                    <Checkbox
                      checked={noPhysics}
                      onCheckedChange={(v) => handleNoPhysicsChange(v === true)}
                    />
                    No A-Level Physics
                  </label>
                )}
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <Field
            id="cgpa"
            label="Current CGPA"
            hint="Out of 5.00"
            value={cgpa}
            step="0.01"
            onChange={setCgpa}
          />
          <Field
            id="done"
            label="AU done"
            hint="Letter-graded"
            value={doneAu}
            step="0.5"
            onChange={handleDoneAuChange}
          />
          <Field
            id="left"
            label="AU left"
            hint="After any FGO"
            prompt={
              leftMissing ? "Enter the AU you still have to take" : undefined
            }
            value={leftAu}
            step="0.5"
            onChange={handleLeftAuChange}
          />
        </div>
      </section>

      {leftMissing ? (
        <p className={cn(cardVariants(), "text-muted-foreground p-5 text-sm")}>
          Almost there. Enter the AU you still have to take above and your goals
          appear here.
        </p>
      ) : !active ? (
        <ToolSteps
          steps={[
            {
              title: "Add your grades",
              body: "Upload your transcript, or type your CGPA and the AU you have done and still have left."
            },
            {
              title: "Pick a goal",
              body: "Choose an honours class to see the average grade you need over your remaining AU."
            },
            {
              title: "Test what-ifs",
              body: "Drag the slider to see where a given average grade would leave your final CGPA."
            }
          ]}
        />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-medium">Pick a goal</h2>
            <div>
              {/* Tabs: one sliding "head" joins the picked goal to the panel */}
              <div className="relative grid grid-cols-4">
                <span
                  aria-hidden
                  className="absolute inset-y-0 left-0 w-1/4 transition-transform duration-300 ease-out motion-reduce:transition-none"
                  style={{ transform: `translateX(${activeIdx * 100}%)` }}>
                  <span className="bg-muted absolute inset-0 rounded-t-2xl" />
                  <span
                    className={cn(
                      "absolute bottom-0 -left-4 size-4 transition-opacity duration-300",
                      activeIdx === 0 && "opacity-0"
                    )}
                    style={{ background: CURVE_LEFT }}
                  />
                  <span
                    className={cn(
                      "absolute -right-4 bottom-0 size-4 transition-opacity duration-300",
                      activeIdx === bands.length - 1 && "opacity-0"
                    )}
                    style={{ background: CURVE_RIGHT }}
                  />
                </span>
                {bands.map((b) => (
                  <button
                    key={b.label}
                    type="button"
                    aria-pressed={b === active}
                    onClick={() => {
                      setGoal(b.label)
                      track("goal_selected", { goal: b.label })
                    }}
                    className={cn(
                      "relative z-10 space-y-1 px-2.5 pt-3 pb-4 text-left transition-colors sm:px-4",
                      b === active
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}>
                    <p className="text-xs leading-tight font-medium sm:text-sm">
                      <span className="sm:hidden">
                        {b.label.replace("Highest Distinction", "Highest")}
                      </span>
                      <span className="hidden sm:inline">{b.label}</span>
                    </p>
                    <p className="hidden text-xs sm:block">
                      CGPA {fmt(b.min)}+
                    </p>
                    <p className="flex items-center gap-1.5 text-xs">
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          STATUS_DOT[b.status]
                        )}
                      />
                      <span className="sm:hidden">
                        <span className="sr-only">
                          {STATUS_TEXT[b.status]}{" "}
                        </span>
                        {fmt(b.min)}+
                      </span>
                      <span className="hidden sm:inline">
                        {STATUS_TEXT[b.status]}
                      </span>
                    </p>
                  </button>
                ))}
              </div>

              <div
                className={cn(
                  "bg-muted space-y-8 rounded-tl-2xl rounded-tr-2xl rounded-b-2xl p-5 transition-[border-radius] duration-300 motion-reduce:transition-none md:p-6",
                  activeIdx === 0 && "rounded-tl-none",
                  activeIdx === bands.length - 1 && "rounded-tr-none"
                )}>
                <div className="space-y-3">
                  <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                    {active.label} · CGPA {fmt(active.min)}+
                  </p>
                  {active.status === "possible" && (
                    <>
                      <div className="space-y-1">
                        <p className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">
                          Average {active.grade} or better
                        </p>
                        <p className="text-muted-foreground text-sm">
                          That is {fmt(active.required)} grade points or more
                          across your remaining {r} AU.
                        </p>
                      </div>
                    </>
                  )}
                  {active.status === "secured" && (
                    <div className="space-y-1">
                      <p className="text-success text-4xl font-bold tracking-tighter md:text-5xl">
                        Already secured
                      </p>
                      <p className="text-muted-foreground text-sm">
                        No set of grades over your remaining {r} AU can take you
                        below {fmt(active.min)}.
                      </p>
                    </div>
                  )}
                  {active.status === "out of reach" && (
                    <div className="space-y-1">
                      <p className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">
                        Out of reach
                      </p>
                      <p className="text-muted-foreground text-sm">
                        It needs more than an A average. Straight As over your
                        remaining {r} AU would finish you on{" "}
                        {fmt(projectedCgpa(c, d, r, 5))}.
                      </p>
                    </div>
                  )}
                </div>

                <hr className="border-foreground/15" />

                <div className="space-y-5">
                  <div className="grid grid-cols-2 items-start gap-4">
                    <div>
                      <p className="text-muted-foreground mb-1.5 text-xs">
                        If you average
                      </p>
                      <p className="text-4xl font-bold tracking-tighter tabular-nums md:text-5xl">
                        {gradeFor(avg)}
                      </p>
                      <p className="text-muted-foreground mt-1.5 text-sm">
                        {avg.toFixed(1)} grade points
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-muted-foreground mb-1.5 text-xs">
                        Projected final CGPA
                      </p>
                      <p className="text-4xl font-bold tracking-tighter tabular-nums md:text-5xl">
                        {fmt(final)}
                      </p>
                      <p className="mt-1.5 flex flex-wrap items-center justify-end gap-2">
                        {final - c > 0.005 && (
                          <span className="text-success text-sm font-medium">
                            +{fmt(final - c)}
                          </span>
                        )}
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-medium",
                            finalClass
                              ? "bg-background text-primary"
                              : "bg-background text-muted-foreground"
                          )}>
                          {finalClass ?? "Below Honours"}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {active.status === "possible" && (
                      <div className="relative mx-2 h-5">
                        <span
                          className={cn(
                            "text-primary absolute bottom-0 flex flex-col text-xs font-medium whitespace-nowrap",
                            active.required > 4
                              ? "-translate-x-full items-end"
                              : active.required < 2
                                ? "items-start"
                                : "-translate-x-1/2 items-center"
                          )}
                          style={{ left: pct(active.required) }}>
                          {active.label} needs {fmt(active.required)}
                        </span>
                      </div>
                    )}
                    <div className="relative">
                      {active.status === "possible" && (
                        <span
                          aria-hidden
                          className="bg-primary absolute -top-1 h-2 w-px"
                          style={{
                            left: `calc(0.5rem + (100% - 1rem) * ${(active.required - 1) / 4})`
                          }}
                        />
                      )}
                      <input
                        id="whatif"
                        type="range"
                        aria-label="Average grade points over your remaining AU"
                        min={1}
                        max={5}
                        step={0.5}
                        value={avg}
                        onChange={(e) => setWhatIf(Number(e.target.value))}
                        onPointerUp={() => track("what_if_used")}
                        className="accent-primary block w-full cursor-pointer"
                      />
                    </div>
                    {/* Inset by the thumb radius so letters line up with the thumb */}
                    <div className="relative mx-2 h-6">
                      {SCALE.map(([g, gp]) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            setWhatIf(gp)
                            track("what_if_used")
                          }}
                          className={cn(
                            "hover:text-foreground absolute -translate-x-1/2 rounded px-1.5 py-1 text-xs transition-colors",
                            gp === avg
                              ? "text-foreground font-semibold"
                              : "text-muted-foreground"
                          )}
                          style={{ left: pct(gp) }}>
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <p className="text-muted-foreground text-xs">
            Assumes every remaining AU is letter-graded and earns the same
            average. Some programmes set their own honours bands, so confirm
            with your school. This tool is not official.
          </p>
        </>
      )}

      <RelatedTools
        tools={[
          "/tools/fgo-optimiser",
          "/tools/degree-audit",
          "/tools/au-requirements"
        ]}
      />
    </div>
  )
}

export default CgpaPlanner

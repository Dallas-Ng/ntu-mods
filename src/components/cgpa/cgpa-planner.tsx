"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import { reportError, track as trackEvent } from "@/lib/analytics"
import type { EventSuffix } from "@/lib/analytics-events"
import {
  classFor,
  gradedTotals,
  gradeFor,
  planBands,
  projectedCgpa,
  type BandResult
} from "@/lib/cgpa"
import {
  isExpectedTranscriptError,
  readTranscriptPdf,
  transcriptErrorProps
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
  searchProgrammes,
  type ProgrammeAuEntry
} from "@/lib/programme-au"
import { shareTranscript } from "@/lib/transcript-share"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { textLinkVariants } from "@/components/ui/text-link"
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

const STATUS_TEXT = {
  secured: "Secured",
  possible: "Within reach",
  "out of reach": "Out of reach"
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

const leftAuForProgramme = (totalAu: number, doneAu: string) => {
  const done = doneAu.trim()
  if (!done) return String(Math.max(0, totalAu))
  const doneValue = Number(done)
  if (!Number.isFinite(doneValue)) return String(Math.max(0, totalAu))
  return String(Math.max(0, totalAu - doneValue))
}

const CgpaPlanner = () => {
  const input = useRef<HTMLInputElement>(null)
  const [cgpa, setCgpa] = useState("")
  const [doneAu, setDoneAu] = useState("")
  const [leftAu, setLeftAu] = useState("")
  const [goal, setGoal] = useState("")
  const [whatIf, setWhatIf] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [share, setShare] = useState(false)
  const [source, setSource] = useState<{ sample: boolean; name: string }>()
  const [programme, setProgramme] = useState<ProgrammeAuEntry | null>(null)
  const [programmeCohort, setProgrammeCohort] = useState(
    getLatestProgrammeAuCohort().cohort
  )
  const [noPhysics, setNoPhysics] = useState(false)
  const [programmeQuery, setProgrammeQuery] = useState("")
  const [programmeOpen, setProgrammeOpen] = useState(false)

  const cohortFile = getProgrammeAuCohort(programmeCohort)
  const programmeResults = useMemo(() => {
    const query = programmeQuery.trim()
    if (!query) return []
    return searchProgrammes(cohortFile.programmes, query).slice(0, 8)
  }, [cohortFile.programmes, programmeQuery])
  const programmeTotalAu = programme
    ? computeBucketTargets(programme, { noPhysics }).total
    : 0

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const queryProgramme = params.get("programme")
    const queryCohort = params.get("cohort") ?? undefined

    let entry: ProgrammeAuEntry | undefined
    let cohort = getLatestProgrammeAuCohort().cohort
    let savedNoPhysics = false

    if (queryProgramme) {
      cohort = getProgrammeAuCohort(queryCohort).cohort
      entry = getProgrammeById(queryProgramme, cohort)
    }

    if (!entry) {
      const saved = readSavedProgrammeSelection()
      if (saved) {
        cohort = getProgrammeAuCohort(saved.cohort).cohort
        entry = getProgrammeById(saved.id, cohort)
        savedNoPhysics = Boolean(saved.noPhysics)
      }
    }

    if (!entry) return
    setProgramme(entry)
    setProgrammeCohort(cohort)
    setNoPhysics(savedNoPhysics)
    setLeftAu(
      leftAuForProgramme(
        computeBucketTargets(entry, { noPhysics: savedNoPhysics }).total,
        ""
      )
    )
  }, [])

  function selectProgramme(
    entry: ProgrammeAuEntry,
    options?: {
      cohort?: string
      noPhysics?: boolean
      doneAu?: string
      persist?: boolean
    }
  ) {
    const nextCohort = options?.cohort ?? programmeCohort
    const nextNoPhysics = Boolean(
      options?.noPhysics && entry.flags?.hasPhysicsOption
    )
    const totalAu = computeBucketTargets(entry, {
      noPhysics: nextNoPhysics
    }).total
    setProgramme(entry)
    setProgrammeCohort(nextCohort)
    setNoPhysics(nextNoPhysics)
    setLeftAu(leftAuForProgramme(totalAu, options?.doneAu ?? doneAu))
    setProgrammeQuery("")
    setProgrammeOpen(false)
    if (options?.persist !== false) {
      saveProgrammeSelection({
        cohort: nextCohort,
        id: entry.id,
        ...(nextNoPhysics ? { noPhysics: true } : {})
      })
    }
  }

  function clearProgramme() {
    setProgramme(null)
    setNoPhysics(false)
    setProgrammeQuery("")
    setProgrammeOpen(false)
    saveProgrammeSelection(null)
  }

  function handleDoneAuChange(value: string) {
    setDoneAu(value)
    if (programme) {
      const totalAu = computeBucketTargets(programme, { noPhysics }).total
      setLeftAu(leftAuForProgramme(totalAu, value))
    }
  }

  function handleNoPhysicsChange(checked: boolean) {
    if (!programme?.flags?.hasPhysicsOption) return
    const nextNoPhysics = checked && programme.flags.hasPhysicsOption
    const totalAu = computeBucketTargets(programme, {
      noPhysics: nextNoPhysics
    }).total
    setNoPhysics(nextNoPhysics)
    setLeftAu(leftAuForProgramme(totalAu, doneAu))
    saveProgrammeSelection({
      cohort: programmeCohort,
      id: programme.id,
      ...(nextNoPhysics ? { noPhysics: true } : {})
    })
  }

  async function load(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError("")
    try {
      const parsed = await readTranscriptPdf(file)
      const { mods } = parsed
      const { points, au } = gradedTotals(mods)
      if (au === 0) throw new Error("no modules found")
      const done = String(au)
      setCgpa(fmt(points / au))
      setDoneAu(done)
      setSource({ sample: false, name: file.name })
      const matched = parsed.programme
        ? matchProgrammeFromDegreeAudit(
            getProgrammeAuCohort(programmeCohort).programmes,
            parsed.programme
          )
        : undefined
      if (matched) {
        selectProgramme(matched, {
          cohort: programmeCohort,
          noPhysics: false,
          doneAu: done
        })
      } else if (programme) {
        const totalAu = computeBucketTargets(programme, { noPhysics }).total
        setLeftAu(leftAuForProgramme(totalAu, done))
      } else {
        // No programme match, so the transcript cannot say how many AU are left.
        setTimeout(() => document.getElementById("left")?.focus(), 0)
      }
      track("transcript_loaded", { format: parsed.format ?? "transcript" })
      if (share) shareTranscript("cgpa", mods)
    } catch (e) {
      const props = transcriptErrorProps(e, file)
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
            summary="CGPA and AU filled in below"
            onUpload={() => input.current?.click()}
          />
          {error && <p className="text-destructive text-sm">{error}</p>}
        </>
      ) : (
        <TranscriptDropzone
          busy={busy}
          error={error}
          share={share}
          onShareChange={setShare}
          onFile={(f) => void load(f)}
          onChoose={() => input.current?.click()}
          onSample={() => {
            setSource({ sample: true, name: "Sample data" })
            setCgpa("3.72")
            setDoneAu("78")
            setLeftAu(
              programme
                ? leftAuForProgramme(
                    computeBucketTargets(programme, { noPhysics }).total,
                    "78"
                  )
                : "54"
            )
            setError("")
            track("sample_loaded")
          }}
          onLinkClick={() => track("transcript_link_clicked")}
          description="Drop your official transcript or Degree Audit PDF here to fill the fields below, or enter them yourself."
        />
      )}

      <section className={cn(cardVariants(), "space-y-5 p-5")}>
        <h2 className="text-sm font-medium">Your grades so far</h2>
        <div className="space-y-1.5">
          <label htmlFor="programme-search" className="text-sm font-medium">
            Programme (optional)
          </label>
          <div className="relative">
            <Input
              id="programme-search"
              type="search"
              role="combobox"
              aria-expanded={programmeOpen && programmeQuery.trim() !== ""}
              aria-controls="programme-options"
              aria-autocomplete="list"
              autoComplete="off"
              placeholder={
                programme ? "Change programme" : "Search for your programme"
              }
              value={programmeQuery}
              onChange={(e) => {
                setProgrammeQuery(e.target.value)
                setProgrammeOpen(true)
              }}
              onFocus={() => setProgrammeOpen(true)}
              onBlur={(e) => {
                const container = e.currentTarget.parentElement
                if (!container?.contains(e.relatedTarget as Node | null)) {
                  setProgrammeOpen(false)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setProgrammeOpen(false)
              }}
              className="bg-background"
            />
            {programmeOpen && programmeQuery.trim() !== "" && (
              <div
                id="programme-options"
                role="listbox"
                className="bg-popover text-popover-foreground absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border p-1 shadow-md">
                {programmeResults.length === 0 ? (
                  <p className="text-muted-foreground px-2 py-1.5 text-sm">
                    No matching programmes
                  </p>
                ) : (
                  programmeResults.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      role="option"
                      aria-selected={entry.id === programme?.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectProgramme(entry)}
                      className="hover:bg-accent focus-visible:bg-accent flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-sm px-2 py-1.5 text-left text-sm outline-hidden">
                      <span>{formatProgrammeDisplayName(entry)}</span>
                      <span className="text-muted-foreground text-xs">
                        {computeBucketTargets(entry).total} AU ·{" "}
                        {entry.durationYears}{" "}
                        {entry.durationYears === 1 ? "year" : "years"}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          {programme && (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <p className="text-muted-foreground text-xs">
                  {formatProgrammeDisplayName(programme)}: {programmeTotalAu} AU
                  total ({cohortFile.academicYear} intake). AU left is filled
                  from AU done; edit it if pass/fail AU such as internship or
                  ICC reduces the graded AU you have left.
                </p>
                <button
                  type="button"
                  onClick={clearProgramme}
                  className={cn(
                    textLinkVariants({ variant: "muted" }),
                    "shrink-0 text-xs"
                  )}>
                  Clear
                </button>
              </div>
              {programme.flags?.hasPhysicsOption && (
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
            onChange={setLeftAu}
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
              <div className="bg-muted relative grid grid-cols-4 rounded-t-2xl">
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
    </div>
  )
}

export default CgpaPlanner

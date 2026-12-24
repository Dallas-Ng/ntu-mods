"use client"

import { useEffect, useMemo, useState } from "react"
import { useBoundState } from "@/state/bound.state"
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"
import { ChevronLeft } from "lucide-react"

import { track } from "@/lib/analytics"
import {
  customCourseIdFromKey,
  isCustomCourseKey
} from "@/lib/custom-course-colors"
import { customCoursesToIndexMap } from "@/lib/custom-course-to-index"
import { latestSemester, latestYear } from "@/lib/semesters"
import {
  describeChange,
  describeIndex,
  groupIntoSteps
} from "@/lib/timetable-change-text"
import {
  acceptClass,
  applyChoices,
  findClashes,
  findTimetableChanges,
  hasTimetableData,
  recordOwnEdits,
  type AcceptedClasses,
  type ChangeChoice,
  type TimetableChange,
  type TimetableData
} from "@/lib/timetable-changes"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { useAllModules } from "@/hooks/use-all-modules"
import { usePlanNames } from "@/hooks/use-plan-names"
import { useQsTimetable } from "@/hooks/use-qs-timetable"
import { useSeasonExams } from "@/hooks/use-season-exams"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { Button } from "@/components/ui/button"
import { ResponsiveModal } from "@/components/ui/responsive-modal"

const NO_CHANGES: TimetableChange[] = []

/** Few enough to compare without scrolling. */
const SHORT_LIST = 3

const Progress = ({
  step,
  total,
  onBack
}: {
  step: number
  total: number
  onBack: () => void
}) => (
  <div className="flex h-8 items-center gap-2">
    {step > 0 && (
      <Button
        variant="ghost"
        size="icon-sm"
        className="-ml-2"
        aria-label="Back"
        onClick={onBack}>
        <ChevronLeft />
      </Button>
    )}
    <div aria-hidden className="flex flex-1 gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn(
            "h-1 flex-1 rounded-full",
            i <= step ? "bg-primary" : "bg-muted"
          )}
        />
      ))}
    </div>
  </div>
)

interface IndexPickerProps {
  moduleKey: string
  indexKey: string
  indexes: Indexes
  /** Classes of everything else in the plan. */
  others: Record<string, Index[]>
  value: string | undefined
  onPick: (index: string) => void
}

const IndexPicker = ({
  moduleKey,
  indexKey,
  indexes,
  others,
  value,
  onPick
}: IndexPickerProps) => {
  const [showAll, setShowAll] = useState(false)
  const options = useMemo(
    () =>
      Object.entries(indexes)
        .filter(([key]) => key !== indexKey)
        .map(([key, slots]) => ({
          key,
          times: describeIndex(slots),
          clashes: findClashes(slots, others).length > 0
        }))
        // Indexes that fit the rest of the plan come first.
        .sort((a, b) => Number(a.clashes) - Number(b.clashes)),
    [indexes, indexKey, others]
  )
  const chosen = options.findIndex(({ key }) => key === value)
  // Coming back to a pick from further down must not hide it.
  const shown =
    showAll || chosen >= SHORT_LIST ? options : options.slice(0, SHORT_LIST)

  return (
    <div className="space-y-2">
      <div
        role="radiogroup"
        aria-label={`New index for ${moduleKey}`}
        className="space-y-2">
        {shown.map(({ key, times, clashes }) => (
          <label
            key={key}
            className="has-checked:border-primary has-checked:ring-primary has-focus-visible:ring-ring flex cursor-pointer items-baseline gap-3 rounded-lg border p-3 text-sm has-checked:ring-1 has-focus-visible:ring-2">
            <input
              type="radio"
              name={`index-${moduleKey}`}
              className="sr-only"
              checked={key === value}
              onChange={() => onPick(key)}
            />
            <span className="font-semibold tabular-nums">{key}</span>
            <span className="min-w-0 flex-1">{times}</span>
            {clashes && (
              <span className="text-destructive text-xs">Clashes</span>
            )}
          </label>
        ))}
      </div>
      {shown.length < options.length && (
        <Button
          variant="link"
          className="px-0"
          onClick={() => setShowAll(true)}>
          Show all {options.length}
        </Button>
      )}
    </div>
  )
}

/**
 * Shows what NTU changed in the open plan since the student last looked, and
 * asks about them one screen at a time. It cannot be dismissed: the plan is
 * only written, and the new classes only accepted, on confirm.
 */
const TimetableChangesDialog = () => {
  const timetables = useBoundState((s) => s.timetables)
  const timetableIndex = useBoundState((s) => s.timetableIndex)
  const planSemesters = useBoundState((s) => s.planSemesters)
  const acceptedClasses = useBoundState((s) => s.acceptedClasses)
  const customCourses = useBoundState((s) => s.customCourses)
  const setAcceptedClasses = useBoundState((s) => s.setAcceptedClasses)
  const confirmChanges = useBoundState((s) => s.confirmTimetableChanges)
  const { label } = usePlanNames()
  const { modules } = useAllModules()
  // A shared link is not a saved plan, so there is nothing to review.
  const isShared = useQsTimetable() !== undefined

  const { indexes, isLoading } = useSeasonIndexes(latestYear, latestSemester)
  const { exams, isLoading: examsLoading } = useSeasonExams(
    latestYear,
    latestSemester
  )
  const data = useMemo<TimetableData>(
    () => ({ semester: CURRENT_SEMESTER_CODE, indexes, exams }),
    [indexes, exams]
  )
  const ready =
    !isShared && !isLoading && !examsLoading && hasTimetableData(data)

  useEffect(() => {
    if (!ready) return
    // Every plan, so a change is still caught in one that is not open.
    const next = timetables.map((timetable, i) =>
      // Older plans get the semester notice instead.
      planSemesters?.[i] === CURRENT_SEMESTER_CODE
        ? recordOwnEdits(timetable, acceptedClasses?.[i], data)
        : acceptedClasses?.[i]
    )
    if (next.some((plan, i) => plan !== acceptedClasses?.[i]))
      setAcceptedClasses(next.map((plan) => plan ?? {}))
  }, [
    ready,
    timetables,
    planSemesters,
    acceptedClasses,
    data,
    setAcceptedClasses
  ])

  const timetable = timetables[timetableIndex]
  const changes = useMemo(
    () =>
      ready && planSemesters?.[timetableIndex] === CURRENT_SEMESTER_CODE
        ? findTimetableChanges(
            timetable,
            acceptedClasses?.[timetableIndex],
            data
          )
        : NO_CHANGES,
    [ready, planSemesters, timetableIndex, timetable, acceptedClasses, data]
  )

  // Fresh data can arrive while the student is answering. An answer holds for
  // as long as the change it was about reads the same, so it is kept by content.
  const answerKeys = useMemo(
    () =>
      Object.fromEntries(
        changes.map((change) => [
          change.moduleKey,
          JSON.stringify([timetableIndex, change])
        ])
      ),
    [changes, timetableIndex]
  )
  const review = Object.values(answerKeys).join()
  const [answers, setAnswers] = useState<Record<string, ChangeChoice>>({})
  const [position, setPosition] = useState({ review: "", step: 0 })
  // Another set of changes starts again from its first screen.
  const step = position.review === review ? position.step : 0
  const goTo = (next: number) => setPosition({ review, step: next })

  const choices = useMemo(
    () => ({
      // A changed class is kept unless the student says so. Something dropped
      // has no default, so a bad scrape cannot remove a course unseen.
      ...Object.fromEntries(
        changes
          .filter(({ kind }) => kind === "updated" || kind === "index-back")
          .map(({ moduleKey }) => [moduleKey, { action: "keep" } as const])
      ),
      ...Object.fromEntries(
        changes.flatMap(({ moduleKey }): [string, ChangeChoice][] => {
          const answer = answers[answerKeys[moduleKey]]
          if (!answer) return []
          // The index picked may itself have been dropped since.
          return answer.action === "switch" &&
            answer.index &&
            !indexes[moduleKey]?.[answer.index]
            ? [[moduleKey, { action: "switch" }]]
            : [[moduleKey, answer]]
        })
      )
    }),
    [changes, answers, answerKeys, indexes]
  )
  const steps = useMemo(() => groupIntoSteps(changes), [changes])

  const planSlots = useMemo(() => {
    const slots: Record<string, Index[]> = customCoursesToIndexMap(
      customCourses[timetableIndex] ?? []
    )
    for (const [key, index] of Object.entries(applyChoices(timetable, choices)))
      slots[key] = indexes[key]?.[index] ?? []
    return slots
  }, [customCourses, timetableIndex, timetable, choices, indexes])

  const nameOf = (key: string) =>
    isCustomCourseKey(key)
      ? (customCourses[timetableIndex]?.find(
          (c) => c.id === customCourseIdFromKey(key)
        )?.name ?? "a custom block")
      : key

  const handleConfirm = (choices: Record<string, ChangeChoice>) => {
    const next = applyChoices(timetable, choices)
    const accepted: AcceptedClasses = {
      ...acceptedClasses?.[timetableIndex]
    }
    for (const { moduleKey } of changes) {
      if (moduleKey in next)
        accepted[moduleKey] = acceptClass(
          data,
          moduleKey,
          next[moduleKey],
          accepted[moduleKey]
        )
      else delete accepted[moduleKey]
    }
    confirmChanges(timetableIndex, next, accepted)

    const count = (action: ChangeChoice["action"]) =>
      changes.filter(({ moduleKey }) => choices[moduleKey]?.action === action)
        .length
    track("timetable_changes_reviewed", {
      kept: count("keep"),
      switched: count("switch"),
      removed: count("remove")
    })
    toast.success("Timetable updated")
  }

  const current = steps[step]
  if (!current) return null
  const [change] = current
  const { moduleKey, indexKey, kind } = change
  const isLast = step === steps.length - 1
  const nextLabel = isLast ? "Update timetable" : "Next"

  const choose = (moduleKey: string, choice: ChangeChoice) =>
    setAnswers((prev) => ({ ...prev, [answerKeys[moduleKey]]: choice }))
  /** Goes on, first noting an answer that needs no further input. */
  const advance = (answer?: ChangeChoice) => {
    if (answer) choose(moduleKey, answer)
    if (!isLast) goTo(step + 1)
    else handleConfirm(answer ? { ...choices, [moduleKey]: answer } : choices)
  }

  const choice: ChangeChoice | undefined = choices[moduleKey]
  const options = indexes[moduleKey] ?? {}
  const { [moduleKey]: _own, ...others } = planSlots
  const picking = kind === "index-gone" || choice?.action === "switch"
  const pickedIndex = choice?.action === "switch" ? choice.index : undefined
  const courseTitle = modules.find(({ code }) => code === moduleKey)?.title

  let headline: string
  let course: string | undefined = [moduleKey, courseTitle]
    .filter(Boolean)
    .join(" ")
  let body: React.ReactNode
  let buttons: React.ReactNode

  if (current.length > 1) {
    const venues = current.flatMap((c) =>
      describeChange(c).map((text) => ({ code: c.moduleKey, ...text }))
    )
    headline = `${venues.length} classes have a new venue`
    course = undefined
    body = (
      <ul className="space-y-3 text-sm">
        {venues.map(({ code, now, was }) => (
          <li key={`${code}${now}`}>
            <p className="text-muted-foreground">{code}</p>
            <p className="font-medium">{now}</p>
            {was && <p className="text-muted-foreground">{was}</p>}
          </li>
        ))}
      </ul>
    )
    buttons = <Button onClick={() => advance()}>{nextLabel}</Button>
  } else if (picking) {
    headline =
      kind === "index-gone"
        ? `Index ${indexKey} is no longer offered`
        : "Pick a new index"
    const clashes = pickedIndex
      ? findClashes(options[pickedIndex] ?? [], others)
      : []
    body = (
      <div className="space-y-3">
        <p className="text-muted-foreground text-sm">
          {kind === "index-gone" && "Pick a new one. "}
          This changes your plan here, not STARS.
        </p>
        <IndexPicker
          key={moduleKey}
          moduleKey={moduleKey}
          indexKey={indexKey}
          indexes={options}
          others={others}
          value={pickedIndex}
          onPick={(index) => choose(moduleKey, { action: "switch", index })}
        />
        {clashes.length > 0 && <ClashNote names={clashes.map(nameOf)} />}
      </div>
    )
    buttons = (
      <>
        {kind === "index-gone" ? (
          <Button
            variant="outline"
            onClick={() => advance({ action: "remove" })}>
            Remove course
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() => choose(moduleKey, { action: "keep" })}>
            Keep {indexKey}
          </Button>
        )}
        <Button disabled={!pickedIndex} onClick={() => advance()}>
          {nextLabel}
        </Button>
      </>
    )
  } else if (kind === "course-gone") {
    headline = "This course is no longer offered"
    body = (
      <p className="text-muted-foreground text-sm">
        If you keep it, it stays in your plan but not on the grid.
      </p>
    )
    buttons = (
      <>
        <Button variant="outline" onClick={() => advance({ action: "keep" })}>
          Keep it
        </Button>
        <Button onClick={() => advance({ action: "remove" })}>Remove it</Button>
      </>
    )
  } else {
    const [first, ...rest] =
      kind === "index-back"
        ? [
            {
              about: "class" as const,
              now: `Index ${indexKey} is offered again`,
              was: "It is back on your timetable."
            }
          ]
        : describeChange(change)
    headline = first.now
    const hasNewTime = [first, ...rest].some(
      ({ about }) => about === "time" || about === "class"
    )
    const clashes = hasNewTime
      ? findClashes(options[indexKey] ?? [], others)
      : []
    body = (
      <div className="space-y-3 text-sm">
        {first.was && <p className="text-muted-foreground">{first.was}</p>}
        {rest.map(({ now, was }) => (
          <div key={now}>
            <p className="font-medium">{now}</p>
            {was && <p className="text-muted-foreground">{was}</p>}
          </div>
        ))}
        {clashes.length > 0 && <ClashNote names={clashes.map(nameOf)} />}
      </div>
    )
    buttons = (
      <>
        {Object.keys(options).length > 1 && (
          <Button
            variant="outline"
            onClick={() => choose(moduleKey, { action: "switch" })}>
            Change index
          </Button>
        )}
        <Button onClick={() => advance()}>
          {isLast ? "Update timetable" : "OK, next"}
        </Button>
      </>
    )
  }

  return (
    <ResponsiveModal
      open
      blocking
      nested={false}
      title={
        <div className="flex-1 space-y-1">
          {steps.length > 1 && (
            <Progress
              step={step}
              total={steps.length}
              onBack={() => goTo(step - 1)}
            />
          )}
          {course && (
            <p className="text-muted-foreground text-sm font-normal">
              {course}
            </p>
          )}
          <p
            aria-live="polite"
            className="text-xl leading-snug font-bold text-balance">
            {headline}
          </p>
        </div>
      }
      description={`Change ${step + 1} of ${steps.length} in ${label(timetableIndex)}`}
      className="max-h-[90vh] sm:max-w-md"
      footer={
        <div className="space-y-1">
          <div className="flex gap-2 *:flex-1">{buttons}</div>
          {kind === "index-gone" && (
            <Button
              variant="ghost"
              className="text-muted-foreground w-full"
              onClick={() => advance({ action: "keep" })}>
              Keep {indexKey} anyway
            </Button>
          )}
        </div>
      }>
      {body}
    </ResponsiveModal>
  )
}

const ClashNote = ({ names }: { names: string[] }) => (
  <p className="text-destructive text-sm">Clashes with {names.join(", ")}</p>
)

export default TimetableChangesDialog

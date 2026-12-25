"use client"

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react"
import { useBoundState } from "@/state/bound.state"
import { ChevronLeft } from "lucide-react"

import {
  acceptClass,
  type AcceptedClasses,
  type TimetableData
} from "@/lib/accepted-classes"
import { reportError, track } from "@/lib/analytics"
import {
  customCourseIdFromKey,
  isCustomCourseKey
} from "@/lib/custom-course-colors"
import { customCoursesToIndexMap } from "@/lib/custom-course-to-index"
import {
  describeChange,
  describeExamChange,
  describeIndex,
  describeIndexes,
  groupIntoSteps,
  type ChangeText
} from "@/lib/timetable-change-text"
import {
  applyChoices,
  findClashes,
  type ChangeChoice,
  type TimetableChange
} from "@/lib/timetable-changes"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { useAllModules } from "@/hooks/use-all-modules"
import { usePlanNames } from "@/hooks/use-plan-names"
import { Button } from "@/components/ui/button"
import { ResponsiveModal } from "@/components/ui/responsive-modal"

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
  const options = useMemo(() => {
    const labels = describeIndexes(indexes)
    return (
      Object.entries(indexes)
        .filter(([key]) => key !== indexKey)
        .map(([key, slots]) => ({
          key,
          ...labels[key],
          clashes: findClashes(slots, others).length > 0
        }))
        // Indexes that fit the rest of the plan come first.
        .sort((a, b) => Number(a.clashes) - Number(b.clashes))
    )
  }, [indexes, indexKey, others])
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
        {shown.map(({ key, times, note, clashes }) => (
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
            <span className="min-w-0 flex-1">
              {times}
              {note && (
                <span className="text-muted-foreground block">{note}</span>
              )}
            </span>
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

interface Props {
  /** Which plan the changes are in. */
  plan: number
  changes: TimetableChange[]
  data: TimetableData
}

/** What the review is about, for analytics. Counts only, never the courses. */
const summariseForAnalytics = (changes: TimetableChange[]) => {
  const count = (kind: TimetableChange["kind"]) =>
    changes.filter((change) => change.kind === kind).length
  return {
    courses: changes.length,
    index_gone: count("index-gone"),
    course_gone: count("course-gone"),
    index_back: count("index-back"),
    updated: count("updated"),
    venue_only: changes.filter(
      (change) =>
        change.kind === "updated" &&
        describeChange(change).every(({ about }) => about === "venue")
    ).length
  }
}

/** Long enough to swallow the second half of a double tap. */
const SETTLE_MS = 400

/**
 * Asks about what NTU changed, one screen at a time. It cannot be dismissed:
 * the plan is only written, and the new classes only accepted, on confirm.
 */
const TimetableChangesReview = ({
  plan: timetableIndex,
  changes,
  data
}: Props) => {
  const { indexes } = data
  const timetable = useBoundState((s) => s.timetables[timetableIndex])
  const acceptedClasses = useBoundState((s) => s.acceptedClasses)
  const customCourses = useBoundState((s) => s.customCourses)
  const confirmChanges = useBoundState((s) => s.confirmTimetableChanges)
  const { label } = usePlanNames()
  const { modules } = useAllModules()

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
  // Set when saving fails. The review cannot be dismissed, so without this the
  // student would be stuck in it. The next visit asks again.
  const [failed, setFailed] = useState(false)

  const shown = {
    plan: timetableIndex + 1,
    ...summariseForAnalytics(changes)
  }
  const openedAt = useRef(0)
  // Once per opening, even if newer data changes what is being reviewed.
  const trackShown = useEffectEvent(() =>
    track("timetable_changes_shown", shown)
  )
  useEffect(() => {
    openedAt.current = Date.now()
    trackShown()
  }, [])

  const movedAt = useRef(0)
  const goTo = (next: number) => {
    movedAt.current = Date.now()
    setPosition({ review, step: next })
  }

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

  const currentModule = steps[step]?.[0].moduleKey
  const others = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(planSlots).filter(([key]) => key !== currentModule)
      ),
    [planSlots, currentModule]
  )

  const nameOf = (key: string) =>
    isCustomCourseKey(key)
      ? (customCourses[timetableIndex]?.find(
          (c) => c.id === customCourseIdFromKey(key)
        )?.name ?? "a custom block")
      : key

  const save = (choices: Record<string, ChangeChoice>) => {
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
  }

  const handleConfirm = (choices: Record<string, ChangeChoice>) => {
    try {
      save(choices)
    } catch (error) {
      reportError("timetable_changes_save", error, shown)
      setFailed(true)
      toast.error("Could not update your timetable. Reload to try again.")
      return
    }

    const count = (action: ChangeChoice["action"]) =>
      changes.filter(({ moduleKey }) => choices[moduleKey]?.action === action)
        .length
    track("timetable_changes_reviewed", {
      ...shown,
      seconds: Math.round((Date.now() - openedAt.current) / 1000),
      kept: count("keep"),
      switched: count("switch"),
      removed: count("remove")
    })
    toast.success("Timetable updated")
  }

  const current = steps[step]
  if (!current || failed) return null
  const [change] = current
  const { moduleKey, indexKey, kind } = change
  const isLast = step === steps.length - 1
  const nextLabel = isLast ? "Update timetable" : "Next"

  const choose = (moduleKey: string, choice: ChangeChoice) =>
    setAnswers((prev) => ({ ...prev, [answerKeys[moduleKey]]: choice }))
  /** Goes on, first noting an answer that needs no further input. */
  const advance = (answer?: ChangeChoice) => {
    // The next screen has its buttons in the same place, so a double tap would
    // also answer a question the student has not read.
    if (Date.now() - movedAt.current < SETTLE_MS) return
    if (answer) choose(moduleKey, answer)
    if (!isLast) return goTo(step + 1)
    const final = answer ? { ...choices, [moduleKey]: answer } : choices
    // An index picked earlier can have been dropped by newer data since.
    const open = steps.findIndex((group) =>
      group.some(({ moduleKey }) => {
        const choice = final[moduleKey]
        return !choice || (choice.action === "switch" && !choice.index)
      })
    )
    if (open >= 0) goTo(open)
    else handleConfirm(final)
  }

  const choice: ChangeChoice | undefined = choices[moduleKey]
  const options = indexes[moduleKey] ?? {}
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
    const exam = describeExamChange(change)
    body = (
      <div className="space-y-3">
        {exam && <ChangeLines {...exam} />}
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
    const isBack = kind === "index-back"
    const texts = describeChange(
      // Classes never seen before are not "new" one by one.
      isBack && change.was.length === 0
        ? { ...change, was: change.now }
        : change
    )
    const [first, ...rest] = isBack
      ? [
          {
            about: "class" as const,
            now: `Index ${indexKey} is offered again`,
            was: `It is back on your timetable: ${describeIndex(options[indexKey] ?? [])}.`
          },
          ...texts
        ]
      : texts
    headline = first.now
    const hasNewTime = [first, ...rest].some(({ about }) =>
      ["time", "class", "weeks"].includes(about)
    )
    const clashes = hasNewTime
      ? findClashes(options[indexKey] ?? [], others)
      : []
    body = (
      <div className="space-y-3 text-sm">
        {first.was && <p className="text-muted-foreground">{first.was}</p>}
        {rest.map((text) => (
          <ChangeLines key={text.now} {...text} />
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

const ChangeLines = ({ now, was }: ChangeText) => (
  <div className="text-sm">
    <p className="font-medium">{now}</p>
    {was && <p className="text-muted-foreground">{was}</p>}
  </div>
)

const ClashNote = ({ names }: { names: string[] }) => (
  <p className="text-destructive text-sm">Clashes with {names.join(", ")}</p>
)

export default TimetableChangesReview

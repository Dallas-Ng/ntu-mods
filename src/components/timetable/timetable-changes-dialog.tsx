"use client"

import { useEffect, useMemo, useState } from "react"
import { useBoundState } from "@/state/bound.state"
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"

import { track } from "@/lib/analytics"
import {
  customCourseIdFromKey,
  isCustomCourseKey
} from "@/lib/custom-course-colors"
import { customCoursesToIndexMap } from "@/lib/custom-course-to-index"
import { latestSemester, latestYear } from "@/lib/semesters"
import {
  acceptClass,
  applyChoices,
  compareClasses,
  compareExams,
  describeIndex,
  findClashes,
  findTimetableChanges,
  hasTimetableData,
  isDecided,
  recordOwnEdits,
  type AcceptedClasses,
  type ChangeChoice,
  type ClassChange,
  type TimetableChange,
  type TimetableData
} from "@/lib/timetable-changes"
import { toast } from "@/lib/toast"
import { usePlanNames } from "@/hooks/use-plan-names"
import { useQsTimetable } from "@/hooks/use-qs-timetable"
import { useSeasonExams } from "@/hooks/use-season-exams"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { Button } from "@/components/ui/button"
import { ResponsiveModal } from "@/components/ui/responsive-modal"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"

const NO_CHANGES: TimetableChange[] = []
const NO_CHOICES: Record<string, ChangeChoice> = {}

const DEFAULT_CHOICE: Record<
  TimetableChange["kind"],
  ChangeChoice | undefined
> = {
  updated: { action: "keep" },
  "course-gone": { action: "remove" },
  "index-gone": undefined
}
const ORDER = ["index-gone", "course-gone", "updated"]
const REMOVE = "remove"
const LATER = "keep"

/** Every row uses the same columns, so labels and values line up. */
const COLUMNS = "grid grid-cols-[6rem_1fr_1rem_1fr] gap-x-2"

const ValueRow = ({
  label,
  was,
  now
}: {
  label: string
  was: string
  now: string
}) => (
  <div className={COLUMNS}>
    <dt>{label}</dt>
    <dd className="text-muted-foreground min-w-0 break-words">
      <span className="sr-only">was </span>
      {was}
    </dd>
    <span aria-hidden className="text-muted-foreground">
      →
    </span>
    <dd className="min-w-0 font-medium break-words">
      <span className="sr-only">now </span>
      {now}
    </dd>
  </div>
)

const ClassRows = ({ type, time, status, fields }: ClassChange) => {
  // A new or removed class has no old and new value to set side by side.
  if (status !== "changed")
    return (
      <div className={COLUMNS}>
        <dt>{type}</dt>
        <dd className="col-span-3">
          {status === "added" ? "New class, " : "Removed, was "}
          <span className={status === "added" ? "font-medium" : undefined}>
            {time}
          </span>
        </dd>
      </div>
    )
  return fields.map(({ label, was, now }) => (
    <ValueRow
      key={label}
      label={`${type} ${label.toLowerCase()}`}
      was={was}
      now={now}
    />
  ))
}

interface ChangeRowProps {
  change: TimetableChange
  choice: ChangeChoice | undefined
  onChoose: (choice: ChangeChoice) => void
  indexes: Indexes
  /** Classes of everything else in the plan, with the choices made so far. */
  others: Record<string, Index[]>
  nameOf: (key: string) => string
}

const ChangeRow = ({
  change,
  choice,
  onChoose,
  indexes,
  others,
  nameOf
}: ChangeRowProps) => {
  const { moduleKey, indexKey, kind, was, now, exam } = change
  const removed = choice?.action === "remove"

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

  const chosenIndex =
    choice?.action === "switch"
      ? choice.index
      : choice?.action === "keep"
        ? indexKey
        : undefined
  const clashes = chosenIndex
    ? findClashes(indexes[chosenIndex] ?? [], others)
    : []

  // Only a dropped index has to be answered. Otherwise the picker stays away
  // until the student asks for it.
  const picking = kind === "index-gone" || choice?.action === "switch"

  return (
    <li className="space-y-2 p-3">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{moduleKey}</h3>
        {kind === "course-gone" && (
          <Button
            variant="outline"
            size="sm"
            aria-label={removed ? `Keep ${moduleKey}` : `Remove ${moduleKey}`}
            onClick={() => onChoose({ action: removed ? "keep" : "remove" })}>
            {removed ? "Keep it" : "Remove it"}
          </Button>
        )}
        {kind === "updated" && options.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            aria-label={
              picking
                ? `Keep index ${indexKey} for ${moduleKey}`
                : `Change index for ${moduleKey}`
            }
            onClick={() => onChoose({ action: picking ? "keep" : "switch" })}>
            {picking ? `Keep ${indexKey}` : "Change index"}
          </Button>
        )}
      </div>

      {kind === "course-gone" && (
        <p>
          No longer offered.{" "}
          {removed
            ? "It will be removed from your plan."
            : "It stays in your plan, but not on the grid."}
        </p>
      )}
      {kind === "index-gone" && (
        <p>Index {indexKey} is no longer offered. Pick another one.</p>
      )}

      {picking && (
        <Select
          value={
            choice?.action === "switch"
              ? (choice.index ?? "")
              : (choice?.action ?? "")
          }
          onValueChange={(value) => {
            if (!value) return
            onChoose(
              value === REMOVE || value === LATER
                ? { action: value }
                : { action: "switch", index: value }
            )
          }}>
          <SelectTrigger
            className="w-full"
            aria-label={`New index for ${moduleKey}`}>
            <SelectValue placeholder="Pick a new index" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {options.map(({ key, times, clashes }) => (
              <SelectItem key={key} value={key}>
                <span className="font-medium tabular-nums">{key}</span>{" "}
                <span className="text-muted-foreground">
                  {times}
                  {clashes && " (clashes)"}
                </span>
              </SelectItem>
            ))}
            {kind === "index-gone" && (
              <>
                <SelectItem value={LATER}>Decide later</SelectItem>
                <SelectItem value={REMOVE}>Remove {moduleKey}</SelectItem>
              </>
            )}
          </SelectContent>
        </Select>
      )}

      {kind === "updated" && (
        <dl className="space-y-1.5">
          {/* A new index has its own classes, so these no longer apply. */}
          {choice?.action !== "switch" &&
            compareClasses(was, now).map((row, i) => (
              <ClassRows key={i} {...row} />
            ))}
          {exam && (
            <ValueRow label="Exam" {...compareExams(exam.was, exam.now)} />
          )}
        </dl>
      )}

      {clashes.length > 0 && (
        <p className="text-destructive">
          Clashes with {clashes.map(nameOf).join(", ")}
        </p>
      )}
    </li>
  )
}

/**
 * Shows what NTU changed in the open plan since the student last looked, and
 * asks what to do about each course. It cannot be dismissed: the plan is only
 * written, and the new classes only accepted, on confirm.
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

  const [picked, setPicked] = useState<{
    changes: TimetableChange[]
    choices: Record<string, ChangeChoice>
  }>({ changes: NO_CHANGES, choices: NO_CHOICES })
  // Choices answer one set of changes. Newer data or another plan asks again.
  const pickedChoices = picked.changes === changes ? picked.choices : NO_CHOICES

  const choices = useMemo(
    () =>
      Object.fromEntries(
        changes.map(({ moduleKey, kind }) => [
          moduleKey,
          // Only a dropped index needs an answer. A changed class is kept, and
          // a dropped course leaves the plan, unless the student says so.
          pickedChoices[moduleKey] ?? DEFAULT_CHOICE[kind]
        ])
      ),
    [changes, pickedChoices]
  )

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

  const undecided = changes.filter(
    ({ moduleKey }) => !isDecided(choices[moduleKey])
  )

  const handleConfirm = () => {
    if (undecided.length > 0) return
    const next = applyChoices(timetable, choices)
    const accepted: AcceptedClasses = {
      ...acceptedClasses?.[timetableIndex]
    }
    for (const { moduleKey } of changes) {
      if (moduleKey in next)
        accepted[moduleKey] = acceptClass(data, moduleKey, next[moduleKey])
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

  // What needs an answer first, then what leaves the plan, then the rest.
  const ordered = changes.toSorted(
    (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)
  )

  return (
    <ResponsiveModal
      open={changes.length > 0}
      blocking
      nested={false}
      title={`NTU changed ${label(timetableIndex)}`}
      showDescription
      description="Only your plan here is updated, not STARS."
      className="max-h-[90vh] sm:max-w-lg"
      footer={
        <Button
          className="w-full"
          disabled={undecided.length > 0}
          onClick={handleConfirm}>
          {undecided.length > 0
            ? `Pick an index for ${undecided[0].moduleKey}`
            : "Update timetable"}
        </Button>
      }>
      <ul className="divide-y rounded-lg border text-xs sm:text-sm">
        {ordered.map((change) => {
          const { [change.moduleKey]: _own, ...others } = planSlots
          return (
            <ChangeRow
              key={change.moduleKey}
              change={change}
              choice={choices[change.moduleKey]}
              onChoose={(choice) =>
                setPicked({
                  changes,
                  choices: { ...pickedChoices, [change.moduleKey]: choice }
                })
              }
              indexes={indexes[change.moduleKey] ?? {}}
              others={others}
              nameOf={nameOf}
            />
          )
        })}
      </ul>
    </ResponsiveModal>
  )
}

export default TimetableChangesDialog

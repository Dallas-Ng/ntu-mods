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
  describeIndex,
  describeSlot,
  findClashes,
  findTimetableChanges,
  hasTimetableData,
  recordOwnEdits,
  type AcceptedClasses,
  type AcceptedSlot,
  type ChangeChoice,
  type TimetableChange,
  type TimetableData
} from "@/lib/timetable-changes"
import { toast } from "@/lib/toast"
import { usePlanNames } from "@/hooks/use-plan-names"
import { useQsTimetable } from "@/hooks/use-qs-timetable"
import { useSeasonExams } from "@/hooks/use-season-exams"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { Button } from "@/components/ui/button"
import { ModalFooter, ModalNote } from "@/components/ui/modal-parts"
import { ResponsiveModal } from "@/components/ui/responsive-modal"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"

const NO_CHANGES: TimetableChange[] = []
const NO_CHOICES: Record<string, ChangeChoice> = {}
const KEEP = "keep"
const REMOVE = "remove"

const toValue = (choice: ChangeChoice | undefined) =>
  !choice ? "" : choice.action === "switch" ? choice.index : choice.action

const fromValue = (value: string): ChangeChoice =>
  value === KEEP || value === REMOVE
    ? { action: value }
    : { action: "switch", index: value }

const summary = ({ kind, indexKey, was, now, exam }: TimetableChange) => {
  if (kind === "course-gone") return "No longer offered this semester"
  if (kind === "index-gone") return `Index ${indexKey} is no longer offered`
  if (!was.length && !now.length && exam) return "Exam changed"
  return `Classes changed for index ${indexKey}`
}

const SlotList = ({
  label,
  slots,
  exam
}: {
  label: string
  slots: AcceptedSlot[]
  exam?: string | null
}) => {
  if (!slots.length && exam === undefined) return null
  return (
    <div className="flex gap-3 text-xs">
      <p className="text-muted-foreground w-8 shrink-0">{label}</p>
      <ul className="min-w-0 space-y-0.5">
        {slots.map((slot) => (
          <li key={slot.join("|")}>{describeSlot(slot)}</li>
        ))}
        {exam !== undefined && <li>Exam: {exam ?? "none listed"}</li>}
      </ul>
    </div>
  )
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

  return (
    <li className="space-y-2.5 rounded-lg border p-3">
      <div>
        <h3 className="text-sm font-medium">{moduleKey}</h3>
        <p className="text-muted-foreground text-xs">{summary(change)}</p>
      </div>

      <div className="space-y-1.5">
        <SlotList label="Was" slots={was} exam={exam?.was} />
        <SlotList label="Now" slots={now} exam={exam?.now} />
      </div>

      <Select
        value={toValue(choice)}
        onValueChange={(value) => value && onChoose(fromValue(value))}>
        <SelectTrigger aria-label={`What to do with ${moduleKey}`}>
          <SelectValue placeholder="Choose what to do" />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectGroup>
            <SelectItem value={KEEP}>
              {kind === "updated"
                ? `Keep index ${indexKey}`
                : "Keep in my plan, off the grid"}
            </SelectItem>
            <SelectItem value={REMOVE}>Remove {moduleKey}</SelectItem>
          </SelectGroup>
          {options.length > 0 && (
            <SelectGroup>
              <SelectLabel>Switch index</SelectLabel>
              {options.map(({ key, times, clashes }) => (
                <SelectItem key={key} value={key}>
                  {key} · {times}
                  {clashes && " · clashes"}
                </SelectItem>
              ))}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>

      {clashes.length > 0 && (
        <ModalNote tone="danger">
          Clashes with {clashes.map(nameOf).join(", ")}.
        </ModalNote>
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
          // Keeping a class that still runs is the safe default. One that is
          // gone has no default, so the student has to decide.
          pickedChoices[moduleKey] ??
            (kind === "updated" ? ({ action: "keep" } as const) : undefined)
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

  const undecided = changes.filter(({ moduleKey }) => !choices[moduleKey])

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

  return (
    <ResponsiveModal
      open={changes.length > 0}
      blocking
      nested={false}
      title="What has changed in your timetable"
      showDescription
      description={`NTU changed ${changes.length} ${changes.length === 1 ? "course" : "courses"} in ${label(timetableIndex)}. Check each one, then confirm to carry on.`}
      className="max-h-[90vh] sm:max-w-lg"
      footer={
        <div className="space-y-2">
          {undecided.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Still to decide:{" "}
              {undecided.map(({ moduleKey }) => moduleKey).join(", ")}
            </p>
          )}
          <ModalFooter className="pt-0">
            <Button disabled={undecided.length > 0} onClick={handleConfirm}>
              Confirm and update timetable
            </Button>
          </ModalFooter>
        </div>
      }>
      <div className="space-y-3">
        <ul className="space-y-3">
          {changes.map((change) => {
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
        <ModalNote>
          This only changes your plan on NTUMods, not your registration in
          STARS. If you saved this timetable to your calendar, download it
          again.
        </ModalNote>
      </div>
    </ResponsiveModal>
  )
}

export default TimetableChangesDialog

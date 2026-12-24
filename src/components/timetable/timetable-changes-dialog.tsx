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
import { useAllModules } from "@/hooks/use-all-modules"
import { usePlanNames } from "@/hooks/use-plan-names"
import { useQsTimetable } from "@/hooks/use-qs-timetable"
import { useSeasonExams } from "@/hooks/use-season-exams"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { Button } from "@/components/ui/button"
import {
  ModalFooter,
  ModalNote,
  ModalSection
} from "@/components/ui/modal-parts"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

const NO_CHANGES: TimetableChange[] = []
const NO_CHOICES: Record<string, ChangeChoice> = {}

/** The old value struck out, then the new one. */
const WasNow = ({ was, now }: { was: string; now: string }) => (
  <>
    <del className="text-muted-foreground">
      <span className="sr-only">was </span>
      {was}
    </del>{" "}
    <span aria-hidden className="text-muted-foreground">
      →
    </span>{" "}
    <span className="font-medium">
      <span className="sr-only">now </span>
      {now}
    </span>
  </>
)

const Row = ({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) => (
  <div className="flex gap-3">
    <dt className="text-muted-foreground w-12 shrink-0">{label}</dt>
    <dd className="min-w-0">{children}</dd>
  </div>
)

const ClassRows = ({ type, time, status, fields }: ClassChange) => {
  const moved = fields.some(({ label }) => label === "Time")
  return (
    <div className="space-y-1">
      <p className="font-medium">
        {type}
        {/* A new time has its own row below. */}
        {!moved && (
          <span className="text-muted-foreground font-normal"> · {time}</span>
        )}
        {status === "added" && <span className="text-success"> · Added</span>}
        {status === "removed" && (
          <span className="text-destructive"> · Removed</span>
        )}
      </p>
      {fields.length > 0 && (
        <dl className="space-y-0.5">
          {fields.map(({ label, was, now }) => (
            <Row key={label} label={label}>
              <WasNow was={was} now={now} />
            </Row>
          ))}
        </dl>
      )}
    </div>
  )
}

interface ChangeCardProps {
  change: TimetableChange
  title?: string
  choice: ChangeChoice | undefined
  onChoose: (choice: ChangeChoice) => void
  indexes: Indexes
  /** Classes of everything else in the plan, with the choices made so far. */
  others: Record<string, Index[]>
  nameOf: (key: string) => string
}

const ChangeCard = ({
  change,
  title,
  choice,
  onChoose,
  indexes,
  others,
  nameOf
}: ChangeCardProps) => {
  const { moduleKey, indexKey, kind, was, now, exam } = change
  const gone = kind !== "updated"
  const switching = choice?.action === "switch"

  const { fitting, clashing } = useMemo(() => {
    const options = Object.entries(indexes)
      .filter(([key]) => key !== indexKey)
      .map(([key, slots]) => ({
        key,
        times: describeIndex(slots),
        clashes: findClashes(slots, others).length > 0
      }))
    return {
      fitting: options.filter(({ clashes }) => !clashes),
      clashing: options.filter(({ clashes }) => clashes)
    }
  }, [indexes, indexKey, others])
  const canSwitch = fitting.length + clashing.length > 0

  const chosenIndex = switching
    ? choice.index
    : choice?.action === "keep"
      ? indexKey
      : undefined
  const clashes = chosenIndex
    ? findClashes(indexes[chosenIndex] ?? [], others)
    : []

  const wasTimes = describeIndex(
    was.map(([type, , day, time]) => ({ type, day, time }))
  )

  return (
    <li className="space-y-3 rounded-lg border p-3 text-xs">
      <div>
        <h4 className="text-sm font-medium">
          {moduleKey}
          {title && (
            <span className="text-muted-foreground font-normal"> {title}</span>
          )}
        </h4>
        {gone && (
          <p className="text-destructive">
            {kind === "index-gone"
              ? `Index ${indexKey} is no longer offered`
              : "Not offered this semester"}
          </p>
        )}
      </div>

      {gone && wasTimes && (
        <dl>
          <Row label="Was">{wasTimes}</Row>
        </dl>
      )}
      {!gone &&
        compareClasses(was, now).map((row, i) => (
          <ClassRows key={i} {...row} />
        ))}
      {exam && (
        <div className="space-y-1">
          <p className="font-medium">Exam</p>
          <p>
            <WasNow was={exam.was ?? "None"} now={exam.now ?? "None"} />
          </p>
        </div>
      )}

      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        aria-label={`What to do with ${moduleKey}`}
        value={choice?.action ?? ""}
        onValueChange={(value) => {
          // Clicking the chosen one again emits "", which is not an answer.
          if (value) onChoose({ action: value as ChangeChoice["action"] })
        }}
        className="w-full">
        <ToggleGroupItem value="keep" className={actionClass}>
          {gone ? "Leave it" : `Keep ${indexKey}`}
        </ToggleGroupItem>
        {canSwitch && (
          <ToggleGroupItem value="switch" className={actionClass}>
            Switch index
          </ToggleGroupItem>
        )}
        <ToggleGroupItem value="remove" className={actionClass}>
          Remove
        </ToggleGroupItem>
      </ToggleGroup>

      {gone && choice?.action === "keep" && (
        <p className="text-muted-foreground">
          Stays in your plan, but not on the grid.
        </p>
      )}

      {switching && (
        <Select
          value={choice.index ?? ""}
          onValueChange={(index) =>
            index && onChoose({ action: "switch", index })
          }>
          <SelectTrigger aria-label={`New index for ${moduleKey}`}>
            <SelectValue placeholder="Pick an index" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <IndexOptions label="Fits your plan" options={fitting} />
            <IndexOptions label="Clashes with your plan" options={clashing} />
          </SelectContent>
        </Select>
      )}

      {clashes.length > 0 && (
        <ModalNote tone="danger">
          Clashes with {clashes.map(nameOf).join(", ")}.
        </ModalNote>
      )}
    </li>
  )
}

const actionClass =
  "hover:bg-accent hover:text-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground flex-1 text-xs"

const IndexOptions = ({
  label,
  options
}: {
  label: string
  options: { key: string; times: string }[]
}) =>
  options.length > 0 && (
    <SelectGroup>
      <SelectLabel className="text-muted-foreground text-xs">
        {label}
      </SelectLabel>
      {options.map(({ key, times }) => (
        <SelectItem key={key} value={key}>
          <span className="font-medium tabular-nums">{key}</span>{" "}
          <span className="text-muted-foreground">{times}</span>
        </SelectItem>
      ))}
    </SelectGroup>
  )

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

  // What needs an answer comes first; the rest is only there to check.
  const sections = [
    {
      title: "Needs a decision",
      items: changes.filter(({ kind }) => kind !== "updated")
    },
    {
      title: "Changed classes and exams",
      items: changes.filter(({ kind }) => kind === "updated")
    }
  ].filter(({ items }) => items.length > 0)

  return (
    <ResponsiveModal
      open={changes.length > 0}
      blocking
      nested={false}
      title={`${label(timetableIndex)} has changed`}
      showDescription
      description={`NTU updated ${changes.length} of your courses. Check them, then confirm.`}
      className="max-h-[90vh] sm:max-w-lg"
      footer={
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs">
            {undecided.length > 0
              ? `Still to decide: ${undecided.map(({ moduleKey }) => moduleKey).join(", ")}`
              : "This does not change your STARS registration."}
          </p>
          <ModalFooter className="pt-0">
            <Button disabled={undecided.length > 0} onClick={handleConfirm}>
              Update timetable
            </Button>
          </ModalFooter>
        </div>
      }>
      <div className="space-y-5">
        {sections.map(({ title, items }) => (
          <ModalSection key={title} title={`${title} (${items.length})`}>
            <ul className="space-y-2">
              {items.map((change) => {
                const { [change.moduleKey]: _own, ...others } = planSlots
                return (
                  <ChangeCard
                    key={change.moduleKey}
                    change={change}
                    title={
                      modules.find(({ code }) => code === change.moduleKey)
                        ?.title
                    }
                    choice={choices[change.moduleKey]}
                    onChoose={(choice) =>
                      setPicked({
                        changes,
                        choices: {
                          ...pickedChoices,
                          [change.moduleKey]: choice
                        }
                      })
                    }
                    indexes={indexes[change.moduleKey] ?? {}}
                    others={others}
                    nameOf={nameOf}
                  />
                )
              })}
            </ul>
          </ModalSection>
        ))}
        <p className="text-muted-foreground text-xs">
          Saved this timetable to your calendar? Download it again afterwards.
        </p>
      </div>
    </ResponsiveModal>
  )
}

export default TimetableChangesDialog

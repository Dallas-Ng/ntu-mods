"use client"

import { lazy, Suspense, useEffect, useMemo } from "react"
import { useBoundState } from "@/state/bound.state"
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"

import type { TimetableData } from "@/lib/accepted-classes"
import { latestSemester, latestYear } from "@/lib/semesters"
import {
  findTimetableChanges,
  hasTimetableData,
  recordOwnEdits,
  type TimetableChange
} from "@/lib/timetable-changes"
import { useQsTimetable } from "@/hooks/use-qs-timetable"
import { useSeasonExams } from "@/hooks/use-season-exams"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"

// Most visits have nothing to review, so its code is only fetched when one
// does. If that fails the page works as usual and the next visit asks again.
const TimetableChangesReview = lazy(() =>
  import("@/components/timetable/timetable-changes-review").catch(
    (error: unknown) => {
      // The error boundary would keep this from StaleChunkReload, which reloads
      // a tab left open across a deploy, so it is also left unhandled once.
      void Promise.reject(error)
      throw error
    }
  )
)

const NO_CHANGES: TimetableChange[] = []

/**
 * Watches the saved plans for changes by NTU since the student last looked, and
 * opens the review for the plan on screen.
 */
const TimetableChangesDialog = () => {
  const timetables = useBoundState((s) => s.timetables)
  const timetableIndex = useBoundState((s) => s.timetableIndex)
  const planSemesters = useBoundState((s) => s.planSemesters)
  const acceptedClasses = useBoundState((s) => s.acceptedClasses)
  const setAcceptedClasses = useBoundState((s) => s.setAcceptedClasses)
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
      recordOwnEdits(
        timetable,
        acceptedClasses?.[i],
        data,
        planSemesters?.[i] !== CURRENT_SEMESTER_CODE
      )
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
      ready
        ? findTimetableChanges(
            timetable,
            acceptedClasses?.[timetableIndex],
            data,
            planSemesters?.[timetableIndex] !== CURRENT_SEMESTER_CODE
          )
        : NO_CHANGES,
    [ready, planSemesters, timetableIndex, timetable, acceptedClasses, data]
  )

  if (changes.length === 0) return null
  return (
    <Suspense>
      <TimetableChangesReview
        plan={timetableIndex}
        changes={changes}
        data={data}
      />
    </Suspense>
  )
}

export default TimetableChangesDialog

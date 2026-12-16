"use client"

import { TriangleAlert } from "lucide-react"

import { formatSemesterShort, parseSemesterCode } from "@/lib/semesters"
import { useBoundState } from "@/state/bound.state"
import { CURRENT_SEMESTER_CODE } from "@/state/timetable.state"
import { useTimetable } from "@/hooks/use-timetable"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** "2026;1" to "AY2026 S1"; special terms carry no semester number. */
export const semesterLabel = (code: string) => {
  const parsed = parseSemesterCode(code)
  if (!parsed) return code
  return formatSemesterShort(parsed.year, parsed.semester)
}

/**
 * Saved plans keep the semester they were built for. Once the site moves on,
 * the grid can only resolve modules the new semester offers, so say so rather
 * than letting the ones that no longer exist disappear without a word.
 *
 * The plan data is never touched here: only "Start fresh" clears it.
 */
const TimetableSemesterNotice = () => {
  const { qsTimetable, argTimetable, timetable } = useTimetable()
  const timetableIndex = useBoundState((s) => s.timetableIndex)
  const planSemesters = useBoundState((s) => s.planSemesters)
  const startFreshPlan = useBoundState((s) => s.startFreshPlan)

  const savedSemester = planSemesters?.[timetableIndex]

  // Shared links and snapshots are not saved plans, and an empty plan has
  // nothing that could be stale.
  if (qsTimetable || argTimetable) return null
  if (!savedSemester || savedSemester === CURRENT_SEMESTER_CODE) return null
  if (Object.keys(timetable).length === 0) return null

  return (
    <Alert variant="warning" role="note">
      <TriangleAlert />
      <AlertTitle>
        This plan was saved for {semesterLabel(savedSemester)}
      </AlertTitle>
      <AlertDescription className="block">
        <p>
          Modules not offered in {semesterLabel(CURRENT_SEMESTER_CODE)} will not
          show, and class times may differ.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={startFreshPlan}>
          Start fresh
        </Button>
      </AlertDescription>
    </Alert>
  )
}

export default TimetableSemesterNotice

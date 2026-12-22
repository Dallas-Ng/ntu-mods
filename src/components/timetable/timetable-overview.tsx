"use client"

import { useEffect, useState } from "react"

import { track } from "@/lib/analytics"
import {
  PROGRAMME_AU_CHANGE_EVENT,
  readSavedProgrammeSelection,
  type ProgrammeAuSelection
} from "@/lib/programme-au-storage"
import { latestSemester, latestYear } from "@/lib/semesters"
import { useAllModules } from "@/hooks/use-all-modules"
import { useSeasonExams } from "@/hooks/use-season-exams"
import { useTimetable } from "@/hooks/use-timetable"
import { ExternalLinkIcon, TextLink } from "@/components/ui/text-link"

interface TimetableOverviewProps {
  hideProgrammeCue?: boolean
}

const TimetableOverview = ({
  hideProgrammeCue = false
}: TimetableOverviewProps = {}) => {
  const { timetable } = useTimetable()
  const year = latestYear
  const semester = latestSemester
  const { modules } = useAllModules()
  // Shared with the rest of the timetable page, so the file is fetched once.
  const { exams: examMap } = useSeasonExams(year, semester)
  const [savedProgramme, setSavedProgramme] =
    useState<ProgrammeAuSelection | null>(null)

  useEffect(() => {
    if (hideProgrammeCue) {
      setSavedProgramme(null)
      return
    }
    const sync = () => setSavedProgramme(readSavedProgrammeSelection())
    sync()
    window.addEventListener(PROGRAMME_AU_CHANGE_EVENT, sync)
    return () => window.removeEventListener(PROGRAMME_AU_CHANGE_EVENT, sync)
  }, [hideProgrammeCue])

  const moduleMetaMap = Object.fromEntries(
    modules
      .filter((m) => timetable[m.code])
      .map((m) => [m.code, { title: m.title, au: m.au }])
  )

  // Nothing to summarise yet: no empty table, no exam note.
  if (Object.keys(timetable).length === 0) return null

  const totalAu = Object.keys(timetable).reduce((acc, moduleKey) => {
    const au = parseFloat(moduleMetaMap[moduleKey]?.au ?? "0") || 0
    return acc + au
  }, 0)

  const savedName = savedProgramme?.name
  const savedTotalAu = savedProgramme?.totalAu
  const savedDurationYears = savedProgramme?.durationYears
  const typicalLoad =
    !hideProgrammeCue &&
    savedName &&
    savedTotalAu !== undefined &&
    savedTotalAu > 0 &&
    savedDurationYears !== undefined &&
    savedDurationYears > 0
      ? Math.round(savedTotalAu / (savedDurationYears * 2))
      : null

  return (
    <div className="">
      <div className="overflow-x-auto">
        <table className="data-table border-border! w-full rounded-lg! border-2! text-xs! [&_td]:px-2.5! [&_td]:py-1.5! [&_th]:px-2.5! [&_th]:py-1.5!">
          <thead>
            <tr>
              <th>Index</th>
              <th>Module</th>
              <th className="hidden lg:table-cell">Title</th>
              <th>AU</th>
              <th>Exam</th>
            </tr>
          </thead>

          <tbody>
            {Object.entries(timetable).map(([moduleKey, indexKey]) => {
              const meta = moduleMetaMap[moduleKey]
              const moduleTitle = meta?.title ?? ""
              const au = meta?.au ?? "0"
              const exam = examMap[moduleKey]
              const examDisplay = exam
                ? `${exam.date}, ${exam.start_time} - ${exam.end_time}`
                : "-"

              return (
                <tr key={moduleKey}>
                  <td>{indexKey}</td>

                  <td className="font-medium">{moduleKey}</td>

                  <td className="hidden lg:table-cell">
                    <TextLink
                      href={`/mods/${moduleKey}`}
                      onClick={() => track("timetable_overview_module_clicked")}
                      variant="subtle"
                      className="group inline-flex items-center gap-1">
                      {moduleTitle}
                      <ExternalLinkIcon className="size-3 transition-colors group-hover:text-current" />
                    </TextLink>
                  </td>

                  <td>{au}</td>
                  <td>{examDisplay}</td>
                </tr>
              )
            })}
          </tbody>

          <tfoot>
            <tr>
              <td className="font-medium" colSpan={2}>
                Total
              </td>
              <td className="hidden lg:table-cell"></td>
              <td className="font-medium tabular-nums">{totalAu.toFixed(1)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      {savedName && typicalLoad !== null && (
        <p className="text-muted-foreground mt-2 text-xs">
          Your timetable has {totalAu.toFixed(1)} AU. Typical load for{" "}
          {savedName}: ~{typicalLoad} AU/sem.{" "}
          <TextLink href="/tools/au-requirements" variant="muted">
            Programme AU requirements
          </TextLink>
        </p>
      )}
      <p className="text-muted-foreground mt-3 text-xs">
        The Exam information shown may be subject to changes. Students are to
        check the finalised exam timetable with exam seat information, which
        will be available at the &apos;Examination Seating Arrangement&apos;
        webpage, 2 weeks before start of examination. You may visit{" "}
        <TextLink href="/exams">NTUMods exams page</TextLink> for more
        information.
      </p>
    </div>
  )
}

export default TimetableOverview

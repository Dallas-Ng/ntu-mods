import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"

import type { PrecomputedTimetableMatrix } from "../timetable-table/table"
import { TimetableTable } from "../timetable-table/table"

interface Props {
  indexes: Record<string, Index[]>
  precomputedMatrix?: PrecomputedTimetableMatrix
  /** "2026_2": show each index's places left when the feed is for that semester. */
  vacancySemester?: string
  /** The module code the vacancy feed is keyed by; the grid keys by index. */
  vacancyCourse?: string
}

const ModsIndexTable = ({
  indexes,
  precomputedMatrix,
  vacancySemester,
  vacancyCourse
}: Props) => {
  if (Object.values(indexes).length === 0) {
    return (
      <div className={cn(cardVariants(), "p-5 text-center text-sm")}>
        <p className="text-muted-foreground">
          No indexes available for this semester
        </p>
      </div>
    )
  }

  return (
    <TimetableTable
      moduleIndexMap={indexes}
      precomputedMatrix={precomputedMatrix}
      vacancySemester={vacancySemester}
      vacancyCourse={vacancyCourse}
      hideIndex
      fullCell
      showModuleKeyAsCommon
      alwaysHighlightLectures
    />
  )
}

export default ModsIndexTable

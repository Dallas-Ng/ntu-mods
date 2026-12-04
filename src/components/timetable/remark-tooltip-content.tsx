import { StickyNote } from "lucide-react"

import { REMARK_SCOPE_ICON_CLASS } from "@/lib/remark-scope"
import { cn } from "@/lib/utils"

interface Props {
  moduleRemark?: string
  indexRemark?: string
}

/**
 * Shared body for the tooltip shown on the timetable block and the sidebar row
 * — keeps the two in sync when either changes.
 */
export const RemarkTooltipContent = ({ moduleRemark, indexRemark }: Props) => (
  <>
    {moduleRemark && (
      <p>
        <StickyNote
          aria-hidden
          className={cn(
            "mr-1 inline-block size-3 align-text-bottom",
            REMARK_SCOPE_ICON_CLASS.module
          )}
        />
        <span className="font-semibold">Module: </span>
        {moduleRemark}
      </p>
    )}
    {indexRemark && (
      <p>
        <StickyNote
          aria-hidden
          className={cn(
            "mr-1 inline-block size-3 align-text-bottom",
            REMARK_SCOPE_ICON_CLASS.index
          )}
        />
        <span className="font-semibold">Index: </span>
        {indexRemark}
      </p>
    )}
  </>
)

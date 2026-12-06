import { REMARK_SCOPE_ICON_CLASS } from "@/lib/remark-scope"
import { cn } from "@/lib/utils"
import {
  Row,
  TOOLTIP_LIST,
  TOOLTIP_WIDTH
} from "@/components/mods/class-slot-tooltip"
import { NoteDiamond } from "@/components/timetable/note-diamond"

interface Props {
  moduleRemark?: string
  indexRemark?: string
}

const Note = ({
  scope,
  text
}: {
  scope: keyof typeof REMARK_SCOPE_ICON_CLASS
  text: string
}) => (
  <span className="flex min-w-0 items-start gap-1.5">
    <NoteDiamond
      aria-hidden
      className={cn(
        "mt-1.5",
        // Muted grey is too faint on the inverted tooltip surface.
        scope === "module" ? "opacity-80" : REMARK_SCOPE_ICON_CLASS.index
      )}
    />
    <span className="min-w-0">{text}</span>
  </span>
)

/**
 * The notes section of the tooltip on the timetable block and the sidebar row,
 * laid out like the class details above it: a heading, then labelled rows.
 */
export const RemarkTooltipContent = ({ moduleRemark, indexRemark }: Props) => (
  <div className={cn(TOOLTIP_WIDTH, "space-y-1 text-xs")}>
    <p className="font-semibold">Notes</p>
    <dl className={TOOLTIP_LIST}>
      {moduleRemark && (
        <Row label="Module">
          <Note scope="module" text={moduleRemark} />
        </Row>
      )}
      {indexRemark && (
        <Row label="Index">
          <Note scope="index" text={indexRemark} />
        </Row>
      )}
    </dl>
  </div>
)

import type { ComponentProps } from "react"
import { Flag } from "lucide-react"

/**
 * The note marker, filled so it reads at grid-cell size. Colour comes from the
 * caller (`REMARK_SCOPE_ICON_CLASS`), and both fill and stroke follow it.
 */
export const NoteFlag = (props: ComponentProps<typeof Flag>) => (
  <Flag fill="currentColor" {...props} />
)

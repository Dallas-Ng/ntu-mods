import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

/**
 * The note marker: a small diamond, so its corners tell it apart from the round
 * vacancy dot beside it on a grid cell. The colour comes from the caller
 * (`REMARK_SCOPE_ICON_CLASS`) through `currentColor`.
 */
export const NoteDiamond = ({
  className,
  ...props
}: ComponentProps<"span">) => (
  <span
    className={cn(
      "inline-block size-[5px] shrink-0 rotate-45 bg-current",
      className
    )}
    {...props}
  />
)

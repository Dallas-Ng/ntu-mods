import * as React from "react"
import { Search } from "lucide-react"

import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

/**
 * A search input with the icon inset at its left and room for it (`pl-9`).
 * `wrapperClassName` styles the positioning box around the input.
 */
function SearchField({
  className,
  wrapperClassName,
  ...props
}: React.ComponentProps<typeof Input> & { wrapperClassName?: string }) {
  return (
    <div className={cn("relative", wrapperClassName)}>
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input type="search" className={cn("pl-9", className)} {...props} />
    </div>
  )
}

export { SearchField }

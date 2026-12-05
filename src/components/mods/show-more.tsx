import { formatCount } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

/**
 * The "Showing 50 of 1,138" footer with its Show more button, shared by /mods
 * and the topic pages so the two lists page the same way.
 */
const ShowMore = ({
  shown,
  total,
  label = "Show more",
  onClick,
  className
}: {
  shown: number
  total: number
  label?: string
  onClick: () => void
  className?: string
}) => {
  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <p className="text-muted-foreground text-xs tabular-nums">
        Showing {formatCount(shown)} of {formatCount(total)}
      </p>
      <Button variant="outline" onClick={onClick}>
        {label}
      </Button>
    </div>
  )
}

export default ShowMore

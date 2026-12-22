import { cn } from "@/lib/utils"

// Translucent on purpose: it darkens whatever it sits on, page or card, in
// both themes, so no caller needs its own placeholder colour.
//
// Match the loaded element so nothing moves when data arrives: same outer box,
// padding and gaps at every breakpoint, and one block per line of text, inside a
// wrapper of that line's height. For something sized by its text (a pill, a
// count), wrap typical text made invisible instead of setting a width.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "bg-foreground/10 animate-pulse rounded-md motion-reduce:animate-none",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }

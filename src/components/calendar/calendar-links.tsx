import { useSemesterNow } from "@/hooks/use-semester-now"
import { track } from "@/lib/analytics"
import { cn } from "@/lib/utils"
import { SectionHeading } from "@/components/header"
import { cardVariants } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

import { SEMESTER_LINKS } from "./semester-links"

/** Links that suit this part of the semester. */
const CalendarLinks = () => {
  const now = useSemesterNow()
  const suggested = now && SEMESTER_LINKS[now.phase]

  return (
    <section aria-labelledby="calendar-links" className="space-y-3">
      <SectionHeading id="calendar-links">
        {suggested?.title ?? "Useful links"}
      </SectionHeading>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {suggested
          ? suggested.links.map(({ label, href, desc, icon: Icon }) => (
              <li key={href} className="contents">
                <a
                  href={href}
                  onClick={() =>
                    track("academic_calendar_link_clicked", {
                      href,
                      phase: now.phase
                    })
                  }
                  className={cn(
                    cardVariants({ interactive: true }),
                    "flex min-h-18 min-w-0 items-center gap-3 px-4 py-3"
                  )}>
                  <Icon
                    aria-hidden
                    className="text-muted-foreground size-5 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="text-muted-foreground block text-sm">
                      {desc}
                    </span>
                  </span>
                </a>
              </li>
            ))
          : Array.from({ length: 4 }, (_, i) => (
              <li key={i} aria-hidden>
                <Skeleton className="h-18 rounded-2xl" />
              </li>
            ))}
      </ul>
    </section>
  )
}

export default CalendarLinks

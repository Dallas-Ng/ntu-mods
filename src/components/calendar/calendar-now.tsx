import { lazy, Suspense, useState } from "react"
import { CalendarPlus } from "lucide-react"

import { siteConfig } from "@/config/site"
import { useSemesterNow } from "@/hooks/use-semester-now"
import { track } from "@/lib/analytics"
import { cn } from "@/lib/utils"
import { SectionHeading } from "@/components/header"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

const CalendarDialog = lazy(
  () => import("@/components/timetable/buttons/timetable-calendar-dialog")
)

const FEED_PATH = "/calendar.ics"

const downloadFeed = () => {
  const a = document.createElement("a")
  a.href = FEED_PATH
  a.download = "ntu_academic_calendar.ics"
  document.body.appendChild(a)
  a.click()
  a.remove()
  track("academic_calendar_downloaded")
}

const Subscribe = () => {
  const [open, setOpen] = useState(false)
  // Stays mounted after the first open, so closing can animate.
  const [opened, setOpened] = useState(false)
  return (
    <>
      <Button
        variant="outline"
        className="shrink-0 self-end"
        onClick={() => {
          setOpened(true)
          setOpen(true)
        }}>
        <CalendarPlus aria-hidden />
        Add to calendar
      </Button>
      {opened && (
        <Suspense fallback={null}>
          <CalendarDialog
            open={open}
            onOpenChange={setOpen}
            loading={false}
            onDownload={downloadFeed}
            feedUrl={`${siteConfig.url}${FEED_PATH}`}
            description="See NTU's semester dates in your own calendar app."
            whatYouGet="Teaching weeks, recess, revision and exam weeks, public holidays, early dismissals and key events. Your own classes are not included: export those from the timetable planner."
            note="Your calendar app checks the link for changes, so new dates appear without importing again. A downloaded file does not update."
            onSubscribe={() => track("academic_calendar_subscribed")}
            onCopied={() => track("academic_calendar_feed_copied")}
          />
        </Suspense>
      )}
    </>
  )
}

/** Where the semester is today, with same-height placeholders until known. */
const CalendarNow = () => {
  const now = useSemesterNow()
  return (
    <section
      aria-labelledby="calendar-now"
      className={cn(
        cardVariants(),
        "flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
      )}>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-muted-foreground text-sm">Right now</p>
        <SectionHeading id="calendar-now">
          {now?.headline ?? (
            <>
              <span className="sr-only">Semester status</span>
              <Skeleton className="h-7 w-64 max-w-full" />
            </>
          )}
        </SectionHeading>
        <div className="text-muted-foreground min-h-20 text-sm md:min-h-10">
          {now ? (
            <>
              <p className="text-pretty">{now.detail}</p>
              {now.nextDayOff && (
                <p className="text-pretty">
                  Next day off {now.nextDayOff.when}: {now.nextDayOff.text}.
                </p>
              )}
            </>
          ) : (
            <div className="space-y-1">
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-4 w-80 max-w-full" />
            </div>
          )}
        </div>
      </div>
      <Subscribe />
    </section>
  )
}

export default CalendarNow

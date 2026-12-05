"use client"

import { CalendarOff, Dumbbell, Languages, Shapes, Tags } from "lucide-react"

import type { LandingMatch } from "@/lib/landing-match"
import { track } from "@/lib/analytics"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"

/**
 * Keyed by path because the card does not bundle the landing page config. The
 * icons match the ones the nav uses for the same pages, and topics share Tags.
 */
const PAGE_ICONS: Record<string, React.ReactNode> = {
  "/bde": <Shapes className="size-5" />,
  "/bde/no-exam": <CalendarOff className="size-5" />,
  "/bde/languages": <Languages className="size-5" />,
  "/bde/sports": <Dumbbell className="size-5" />,
  "/topics": <Tags className="size-5" />
}

const OTHER_ICON = <Shapes className="size-5" />
const TOPIC_ICON = <Tags className="size-5" />

const iconFor = (path: string): React.ReactNode =>
  PAGE_ICONS[path] ?? (path.startsWith("/topics/") ? TOPIC_ICON : OTHER_ICON)

/**
 * The landing page that covers the current filters, as a blue callout so it
 * reads as a suggestion rather than another module card in the list below.
 */
const ModsLandingCard = ({ page }: { page: LandingMatch }) => {
  return (
    <div
      className={cn(
        cardVariants({ interactive: true }),
        "bg-primary-subtle relative flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4"
      )}>
      <span
        aria-hidden
        className="bg-background text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
        {iconFor(page.path)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{page.name}</span>
        <span className="text-muted-foreground block text-sm text-pretty">
          {page.summary}
        </span>
      </span>
      {/* The button is the only link; its stretched after: covers the card. */}
      <Button asChild size="sm" className="w-full shrink-0 sm:w-auto">
        <a
          href={page.path}
          onClick={() =>
            track("mods_landing_card_clicked", { landing_path: page.path })
          }
          className="after:absolute after:inset-0">
          Open {page.name}
        </a>
      </Button>
    </div>
  )
}

export default ModsLandingCard

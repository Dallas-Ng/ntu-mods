"use client"

import type { LandingMatch } from "@/lib/landing-match"
import { track } from "@/lib/analytics"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { CardCta } from "@/components/ui/text-link"

/** A link to the landing page that covers the current filters. */
const ModsLandingCard = ({ page }: { page: LandingMatch }) => (
  <a
    href={page.path}
    onClick={() =>
      track("mods_landing_card_clicked", { landing_path: page.path })
    }
    className={cn(
      cardVariants({ interactive: true }),
      "group flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    )}>
    <span className="min-w-0">
      <span className="block text-sm font-semibold">{page.name}</span>
      <span className="text-muted-foreground block text-sm text-pretty">
        {page.summary}
      </span>
    </span>
    <CardCta className="shrink-0">Open the page</CardCta>
  </a>
)

export default ModsLandingCard

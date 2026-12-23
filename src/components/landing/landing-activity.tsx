import { ChevronRight } from "lucide-react"

import {
  CHANGELOG,
  getReleaseSlug,
  type ChangelogCategory
} from "@/config/changelog-data"
import { formatCount, formatShortDate, parseDisplayDateUtc } from "@/lib/format"
import { getDataUpdates } from "@/lib/server/data-updates"
import { LISTED_SITE_CHANGES, SITE_CHANGES } from "@/lib/server/site-changes"
import { singaporeDateParts } from "@/lib/singapore-time"
import { countByMonth } from "@/lib/site-changes"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { CardCta, TextLink } from "@/components/ui/text-link"

export function countReleasesInLast12Months(
  releases: { date: string }[],
  now = new Date()
): number {
  const { year, month, day } = singaporeDateParts(now)
  const cutoffDay = month === 2 && day === 29 ? 28 : day
  const cutoffMs = Date.UTC(year - 1, month - 1, cutoffDay)
  const todayMs = Date.UTC(year, month - 1, day)
  return releases.filter((r) => {
    const ms = parseDisplayDateUtc(r.date)
    return !Number.isNaN(ms) && ms > cutoffMs && ms <= todayMs
  }).length
}

const LATEST_DATA = getDataUpdates()[0]

// What a student would come back for; policy and data-only releases are left to
// the changelog.
const WORTH_SHOWING: ChangelogCategory[] = ["New Feature", "Improvement"]
const RECENT = CHANGELOG.filter((release) =>
  release.items.some((item) => WORTH_SHOWING.includes(item.category))
).slice(0, 4)

// Oldest first, for the chart.
const MONTHS = countByMonth(LISTED_SITE_CHANGES).slice(0, 8).reverse()
const BUSIEST = Math.max(...MONTHS.map((month) => month.total))

/** Changes per month as bars. Hidden from screen readers: the card says it. */
const MonthlyChanges = () => (
  <div
    aria-hidden="true"
    className="bg-background flex min-h-44 flex-1 gap-2 rounded-xl px-4 pt-4 pb-3 md:px-6">
    {MONTHS.map((month, i) => (
      <div
        key={month.id}
        className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-xs">
        <div className="flex w-full flex-1 flex-col items-center justify-end gap-1">
          <span className="font-semibold tabular-nums">{month.total}</span>
          {/* The number above needs its share of the height */}
          <span
            className={cn(
              "w-full max-w-10 rounded-md",
              i === MONTHS.length - 1 ? "bg-primary" : "bg-primary/40"
            )}
            style={{ height: `${(month.total / BUSIEST) * 80}%` }}
          />
        </div>
        <span className="text-muted-foreground">{month.label.slice(0, 3)}</span>
      </div>
    ))}
  </div>
)

// Why the site can be trusted: the data is checked daily, and it keeps getting
// better.
const LandingActivity = () => (
  <section className="mx-auto max-w-7xl px-4">
    <div className="mb-10 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        <h2 className="landing-reveal max-w-2xl text-3xl leading-none font-bold tracking-tighter md:text-4xl">
          Here since 2023.{" "}
          <span className="block">Checked against NTU every day.</span>
        </h2>
        <p className="mt-4 max-w-2xl text-sm md:text-base">
          When NTU changes a module, class index or exam, NTUMods picks it up at
          the next daily check, so you are not planning with last semester's
          data.
        </p>
      </div>
      <TextLink
        href="/changelog"
        variant="action"
        className="shrink-0 text-base">
        Read the changelog
      </TextLink>
    </div>

    <div
      className={cn(
        "grid gap-3 [&>*]:min-w-0",
        MONTHS.length > 0 && "lg:grid-cols-[7fr_5fr]"
      )}>
      <div className="flex flex-col gap-3">
        <a
          href={LATEST_DATA.href}
          className="group landing-reveal bg-primary text-primary-foreground hover:bg-primary/90 flex min-h-44 flex-col justify-between gap-6 rounded-2xl p-5 transition-colors duration-150 md:p-6">
          <p className="text-4xl leading-none font-bold tracking-tighter md:text-5xl">
            {LATEST_DATA.label}
          </p>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-lg font-semibold">Last change to NTU data</p>
              <p className="text-sm">See which courses changed</p>
            </div>
            <ChevronRight
              aria-hidden="true"
              className="size-6 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
            />
          </div>
        </a>

        <div className={cn(cardVariants(), "flex-1 p-2 md:p-3")}>
          <h3 className="px-3 pt-3 pb-1 text-lg font-semibold">
            New on NTUMods
          </h3>
          <ul>
            {RECENT.map((release) => (
              <li key={release.id}>
                <a
                  href={`/changelog#${getReleaseSlug(release)}`}
                  className="hover:bg-accent flex flex-col gap-0.5 rounded-xl px-3 py-2.5 transition-colors duration-150 sm:flex-row sm:items-baseline sm:gap-4">
                  <span className="text-muted-foreground text-sm sm:w-24 sm:shrink-0">
                    {release.date}
                  </span>
                  <span className="text-base leading-snug font-semibold">
                    {release.title}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {MONTHS.length > 0 && (
        <a
          href="/changelog"
          className={cn(
            cardVariants({ interactive: true }),
            "landing-reveal group flex flex-col gap-5 p-5 md:p-6"
          )}>
          <MonthlyChanges />
          <div>
            <h3 className="text-2xl leading-tight font-bold tracking-tight md:text-3xl">
              {formatCount(
                countReleasesInLast12Months(
                  SITE_CHANGES.map(({ date }) => ({
                    date: formatShortDate(date)
                  }))
                )
              )}{" "}
              changes in 12 months
            </h3>
            <p className="mt-3 max-w-md text-sm md:text-base">
              New features, bug fixes, data updates and technical work, counted
              by month.
            </p>
          </div>
          <CardCta>See all changes</CardCta>
        </a>
      )}
    </div>
  </section>
)

export default LandingActivity

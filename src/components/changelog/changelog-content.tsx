import type { ReactNode } from "react"
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Link as LinkIcon
} from "lucide-react"

import {
  CHANGELOG,
  ChangelogLink,
  ChangelogLinkCheckProvider,
  getReleaseSlug
} from "@/config/changelog-data"
import { siteConfig } from "@/config/site"
import { groupByDay, leftOut, type ChangelogDay } from "@/lib/changelog-days"
import {
  formatMonthYear,
  formatShortDate,
  parseDisplayDateUtc
} from "@/lib/format"
import { isKnownModulePath } from "@/lib/known-module-paths"
import { getDataUpdates, type DataUpdateItem } from "@/lib/server/data-updates"
import { LISTED_SITE_CHANGES } from "@/lib/server/site-changes"
import type { SiteChangeKind } from "@/lib/site-changes"
import { cn } from "@/lib/utils"
import { cardVariants, controlOnCard } from "@/components/ui/card"
import { TextLink } from "@/components/ui/text-link"
import Container from "@/components/container"
import Header, { SectionHeading } from "@/components/header"
import { NewBadge } from "@/components/new-dot"

// In the order the changes of a day are listed.
const KIND_STYLES: Record<SiteChangeKind, string> = {
  "New Feature": "bg-success-subtle text-success",
  Improvement: "bg-primary-subtle text-primary",
  Performance: "bg-foreground/10 text-foreground",
  "Bug Fix": "bg-destructive-subtle text-destructive",
  Content: "bg-warning-subtle text-warning",
  Data: "bg-warning-subtle text-warning",
  Technical: "bg-foreground/10 text-muted-foreground"
}
const KIND_ORDER = Object.keys(KIND_STYLES) as SiteChangeKind[]

interface Change {
  kind: SiteChangeKind
  content: ReactNode
  /** Anchor of a data update. */
  id?: string
}

/** A change read from git or the data updates, not written for the page. */
interface OtherChange extends Change {
  date: string
}

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Links the module codes and named pages in an automated data update. */
const linkifyItemText = (item: DataUpdateItem): ReactNode => {
  if (!item.text) return item.content

  const hrefs = new Map([
    ...(item.courses ?? []).map((code) => [code, `/mods/${code}`] as const),
    ...(item.links ?? []).map(({ label, href }) => [label, href] as const)
  ])
  if (hrefs.size === 0) return item.text

  const labels = [...hrefs.keys()].sort((a, b) => b.length - a.length)
  // The group keeps the labels in the split, at the odd positions.
  return item.text
    .split(
      new RegExp(
        `(?<![A-Za-z0-9])(${labels.map(escapeRegExp).join("|")})(?![A-Za-z0-9])`
      )
    )
    .map((part, i) =>
      i % 2 === 1 ? (
        <ChangelogLink key={i} href={hrefs.get(part) ?? ""}>
          {part}
        </ChangelogLink>
      ) : (
        part
      )
    )
}

// Cards are written by hand in changelog-data.tsx. What they leave out is
// generated: it sits behind a button on that day's card, or on a plain line of
// its own on a day without one.

const RELEASES = CHANGELOG.map((release) => ({
  ...release,
  slug: getReleaseSlug(release),
  date: new Date(parseDisplayDateUtc(release.date)).toISOString().slice(0, 10)
}))
const RELEASE_SLUGS = new Set(RELEASES.map(({ slug }) => slug))

const OTHER_CHANGES = [
  ...leftOut(LISTED_SITE_CHANGES, RELEASES).map(
    ({ date, kind, pr, title }): OtherChange => ({
      date,
      kind,
      content: (
        <TextLink variant="subtle" href={`${siteConfig.links.repo}/pull/${pr}`}>
          {title}
        </TextLink>
      )
    })
  ),
  ...getDataUpdates()
    .filter(({ slug }) => !RELEASE_SLUGS.has(slug))
    .map(({ date, slug, items }): OtherChange => ({
      date,
      kind: "Data",
      id: slug,
      content: items.map((item, i) => (
        <span key={i} className="block">
          {linkifyItemText(item)}{" "}
        </span>
      ))
    }))
]

type Release = (typeof RELEASES)[number]
type Day = ChangelogDay<Release, OtherChange>

const DAYS = groupByDay(RELEASES, OTHER_CHANGES)

// Years from this one on are split into months; each one before is one section.
const MONTHS_FROM_YEAR = "2026"

const SECTIONS = new Map<string, Day[]>()
for (const day of DAYS) {
  const year = day.date.slice(0, 4)
  const label = year >= MONTHS_FROM_YEAR ? formatMonthYear(day.date) : year
  SECTIONS.set(label, [...(SECTIONS.get(label) ?? []), day])
}

const sectionId = (label: string) => label.toLowerCase().replace(" ", "-")

/** For the "On this page" navs. */
export const changelogHeadings = [...SECTIONS.keys()].map((label) => {
  const [text, year] = label.split(" ")
  return { id: sectionId(label), depth: 2, text, group: year ?? "Earlier" }
})

/** The changes under their labels, each label named once. */
const Changes = ({ changes }: { changes: Change[] }) => (
  <ul className="divide-border divide-y">
    {KIND_ORDER.map((kind) => ({
      kind,
      ofKind: changes.filter((change) => change.kind === kind)
    }))
      .filter(({ ofKind }) => ofKind.length > 0)
      .map(({ kind, ofKind }) => (
        <li
          key={kind}
          className="flex flex-col items-start gap-1.5 py-3 text-sm leading-6 first:pt-0 last:pb-0 md:flex-row md:gap-4">
          <span className="md:w-28 md:shrink-0">
            <span
              data-markdown-label
              className={cn(
                "inline-flex h-6 w-fit items-center rounded-full px-2 text-xs leading-none font-medium whitespace-nowrap",
                KIND_STYLES[kind]
              )}>
              {kind}
            </span>
          </span>
          <ul className="max-w-full min-w-0 space-y-2">
            {ofKind.map(({ id, content }, i) => (
              <li key={i} id={id} className="scroll-mt-24 break-words">
                {content}
              </li>
            ))}
          </ul>
        </li>
      ))}
  </ul>
)

/** "26 Nov": the year is in the section's heading. */
const DateLine = ({ date }: { date: string }) => (
  <time dateTime={date} className="text-muted-foreground text-sm">
    {formatShortDate(date).replace(/ \d+$/, "")}
  </time>
)

const SUMMARY_CLASS =
  "focus-visible:ring-ring/50 cursor-pointer list-none items-center outline-none focus-visible:ring-[3px] [&::-webkit-details-marker]:hidden"

const Chevron = () => (
  <ChevronRight
    aria-hidden
    className="ease-drawer size-4 shrink-0 transition-transform duration-300 group-open/others:rotate-90 group-has-data-collapsed/others:rotate-0 motion-reduce:transition-none"
  />
)

const count = (changes: OtherChange[]) =>
  `${changes.length} smaller ${changes.length === 1 ? "change" : "changes"}`

/** A day nothing was written for. Plain, so the written cards stand out. */
const OtherDay = ({ date, others }: Day) => (
  <details className="group/others">
    <summary
      className={cn(
        SUMMARY_CLASS,
        "hover:bg-accent flex gap-4 rounded-xl px-5 py-2.5 text-sm transition-colors md:px-6"
      )}>
      <span className="w-14 shrink-0 md:w-28">
        <DateLine date={date} />
      </span>
      <span data-markdown-subheading className="flex-1 font-medium">
        {count(others)}
      </span>
      <Chevron />
    </summary>
    <div className="details-panel">
      <div>
        <div className="px-5 pt-3 pb-5 md:px-6">
          <Changes changes={others} />
        </div>
      </div>
    </div>
  </details>
)

const Card = ({
  release,
  others
}: {
  release: Release
  others: OtherChange[]
}) => (
  <article
    id={release.slug}
    className={cn(cardVariants(), "relative scroll-mt-24 p-5 md:p-6")}>
    {/* The page script unhides this for releases newer than
          `changelog-last-seen`; the ids come from #changelog-ids. */}
    <span
      data-changelog-new-id={release.id}
      hidden
      className="absolute top-4 right-4 md:top-6 md:right-6">
      <NewBadge />
    </span>
    <DateLine date={release.date} />
    <h3 data-markdown-subheading className="mt-1 text-xl font-semibold">
      <a
        href={`#${release.slug}`}
        className="group/link inline-flex items-center gap-2 hover:underline hover:underline-offset-4">
        {release.title}
        <LinkIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0 opacity-0 transition-opacity group-hover/link:opacity-100 group-focus-visible/link:opacity-100"
        />
      </a>
    </h3>
    {release.items.length > 0 && (
      <div className="mt-4">
        <Changes
          changes={release.items.map(({ category, content }) => ({
            kind: category,
            content
          }))}
        />
      </div>
    )}
    {release.note && (
      <p className="text-muted-foreground mt-4 text-sm">{release.note}</p>
    )}
    {others.length > 0 && (
      // The button stays at the bottom right of the card: the list opens above it.
      <details className="group/others relative mt-5 pb-8">
        <summary
          data-markdown-subheading
          className={cn(
            SUMMARY_CLASS,
            controlOnCard,
            "absolute right-0 bottom-0 flex h-8 gap-1.5 rounded-full px-3 text-sm font-medium"
          )}>
          {count(others)}
          <ChevronDown
            aria-hidden
            className="ease-drawer size-4 shrink-0 transition-transform duration-300 group-open/others:rotate-180 group-has-data-collapsed/others:rotate-0 motion-reduce:transition-none"
          />
        </summary>
        <div className="details-panel">
          <div>
            <div className="border-border border-t pt-3 pb-4">
              <Changes changes={others} />
            </div>
          </div>
        </div>
      </details>
    )}
  </article>
)

interface Props {
  /**
   * The "On this page" islands, passed in by the .astro page: `children` is the
   * side nav, `mobileNav` the phone drawer. Everything else here is static
   * HTML; the "New" badges, # links and back to top run from the page's
   * script.
   */
  children?: ReactNode
  mobileNav?: ReactNode
}

const ChangelogContent = ({ children, mobileNav }: Props) => (
  <ChangelogLinkCheckProvider value={isKnownModulePath}>
    <Container size="md">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,48rem)_16rem] [&>*]:min-w-0">
        <div className="space-y-12">
          <Header title="Changelog" subtitle="What's new on NTUMods." />
          {mobileNav}

          {[...SECTIONS].map(([label, days]) => (
            <section
              key={label}
              id={sectionId(label)}
              className="scroll-mt-20 space-y-3">
              <SectionHeading>{label}</SectionHeading>
              {days.map((day) =>
                day.releases.length === 0 ? (
                  <OtherDay key={day.date} {...day} />
                ) : (
                  day.releases.map((release, i) => (
                    <Card
                      key={release.slug}
                      release={release}
                      // Once, under the last card of the day.
                      others={i === day.releases.length - 1 ? day.others : []}
                    />
                  ))
                )
              )}
            </section>
          ))}

          <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm">
            <p>
              Smaller changes are listed from May 2026.{" "}
              <TextLink href={`${siteConfig.links.repo}/commits/main`}>
                See older ones on GitHub
              </TextLink>
            </p>
            <button
              type="button"
              data-changelog-back-to-top
              className="hover:text-foreground inline-flex items-center gap-1.5 transition-colors">
              <ArrowUp className="size-4" />
              Back to top
            </button>
          </div>
        </div>
        {children}
      </div>
    </Container>
  </ChangelogLinkCheckProvider>
)

export default ChangelogContent

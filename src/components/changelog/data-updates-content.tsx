import { type ReactNode } from "react"
import { ArrowUp, Link as LinkIcon } from "lucide-react"

import {
  ChangelogLink,
  ChangelogLinkCheckProvider
} from "@/config/changelog-data"
import { isKnownModulePath } from "@/lib/known-module-paths"
import {
  getDataUpdates,
  type DataUpdate,
  type DataUpdateItem,
  type DataUpdateKind
} from "@/lib/server/data-updates"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { InlineCode } from "@/components/ui/inline-code"
import Container from "@/components/container"
import Header, { SectionHeading } from "@/components/header"
import { ChangelogTabs } from "@/components/changelog/changelog-tabs"
import type { ChangelogHeading } from "@/components/changelog/changelog-toc"

type DataUpdateFilterSlug = "all" | DataUpdateKind

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
]

const KIND_LABELS: Record<DataUpdateKind, string> = {
  courses: "Courses",
  timetables: "Timetables",
  exams: "Exams"
}

const KIND_STYLES: Record<DataUpdateKind, string> = {
  courses: "bg-primary-subtle text-primary",
  timetables: "bg-success-subtle text-success",
  exams: "bg-warning-subtle text-warning"
}

const FILTER_GROUPS: {
  slug: DataUpdateFilterSlug
  label: string
  activeClass: string
}[] = [
  {
    slug: "all",
    label: "All",
    activeClass: "bg-primary-subtle text-primary"
  },
  {
    slug: "courses",
    label: KIND_LABELS.courses,
    activeClass: KIND_STYLES.courses
  },
  {
    slug: "timetables",
    label: KIND_LABELS.timetables,
    activeClass: KIND_STYLES.timetables
  },
  {
    slug: "exams",
    label: KIND_LABELS.exams,
    activeClass: KIND_STYLES.exams
  }
]

const FILTER_INACTIVE_CLASS = "bg-muted text-foreground hover:bg-accent"

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const linkifyItemText = (item: DataUpdateItem): ReactNode => {
  if (!item.text) return item.content

  const linkMap = new Map<string, string>()

  for (const link of item.links ?? []) {
    if (link.label && !linkMap.has(link.label)) {
      linkMap.set(link.label, link.href)
    }
  }

  for (const code of item.courses ?? []) {
    if (code && !linkMap.has(code)) {
      linkMap.set(code, `/mods/${code}`)
    }
  }

  if (linkMap.size === 0) return item.text

  const labels = [...linkMap.keys()].sort((a, b) => b.length - a.length)
  const pattern = new RegExp(
    `(?<![A-Za-z0-9])(${labels.map(escapeRegExp).join("|")})(?![A-Za-z0-9])`,
    "g"
  )

  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(item.text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(item.text.slice(lastIndex, match.index))
    }
    const label = match[1]
    const href = linkMap.get(label)
    if (href) {
      nodes.push(
        <ChangelogLink key={`${match.index}-${label}`} href={href}>
          {label}
        </ChangelogLink>
      )
    } else {
      nodes.push(label)
    }
    lastIndex = match.index + label.length
  }

  if (lastIndex < item.text.length) {
    nodes.push(item.text.slice(lastIndex))
  }

  return nodes
}

const ALL_DATA_UPDATES: DataUpdate[] = getDataUpdates()

const FILTER_COUNTS: Record<DataUpdateFilterSlug, number> = {
  all: ALL_DATA_UPDATES.reduce((sum, entry) => sum + entry.items.length, 0),
  courses: ALL_DATA_UPDATES.reduce(
    (sum, entry) =>
      sum + entry.items.filter((item) => item.kind === "courses").length,
    0
  ),
  timetables: ALL_DATA_UPDATES.reduce(
    (sum, entry) =>
      sum + entry.items.filter((item) => item.kind === "timetables").length,
    0
  ),
  exams: ALL_DATA_UPDATES.reduce(
    (sum, entry) =>
      sum + entry.items.filter((item) => item.kind === "exams").length,
    0
  )
}

const getMonth = (date: string) => {
  const [year, month] = date.split("-")
  const monthName = FULL_MONTHS[Number(month) - 1] ?? month
  return {
    id: `${monthName.toLowerCase()}-${year}`,
    label: `${monthName} ${year}`,
    year,
    order: `${year}-${month}`
  }
}

const MONTHS = (() => {
  const groups = new Map<
    string,
    {
      id: string
      label: string
      year: string
      order: string
      entries: DataUpdate[]
    }
  >()

  for (const entry of ALL_DATA_UPDATES) {
    const month = getMonth(entry.date)
    const group = groups.get(month.id) ?? { ...month, entries: [] }
    group.entries.push(entry)
    groups.set(month.id, group)
  }

  return [...groups.values()].sort((a, b) => b.order.localeCompare(a.order))
})()

/**
 * The "On this page" entries for each data-update type filter, keyed by its
 * `?type=` slug and shared with the .astro page's ChangelogToc islands.
 */
export const dataUpdatesHeadingsByFilter: Record<string, ChangelogHeading[]> =
  Object.fromEntries(
    FILTER_GROUPS.map((group) => [
      group.slug,
      MONTHS.flatMap(({ id, label, year, entries }) => {
        const count =
          group.slug === "all"
            ? entries.length
            : entries.filter((entry) =>
                entry.items.some((item) => item.kind === group.slug)
              ).length

        return count > 0
          ? [{ id, depth: 2, text: label, group: year, count }]
          : []
      })
    ])
  )

const KindBadge = ({ kind }: { kind: DataUpdateKind }) => (
  <span
    data-markdown-label
    className={cn(
      "inline-flex h-6 w-fit items-center rounded-full px-2 text-xs leading-none font-medium whitespace-nowrap",
      KIND_STYLES[kind]
    )}>
    {KIND_LABELS[kind]}
  </span>
)

const DataUpdateFilters = () => (
  <div className="flex flex-wrap gap-2">
    {FILTER_GROUPS.map((filter) => (
      <button
        key={filter.slug}
        type="button"
        data-data-filter={filter.slug}
        data-active-class={filter.activeClass}
        data-inactive-class={FILTER_INACTIVE_CLASS}
        aria-pressed={filter.slug === "all"}
        className={cn(
          "group inline-flex h-8 w-fit items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors",
          filter.slug === "all" ? filter.activeClass : FILTER_INACTIVE_CLASS
        )}>
        {filter.label}
        <span className="text-muted-foreground text-xs tabular-nums group-aria-pressed:text-current">
          {FILTER_COUNTS[filter.slug]}
        </span>
      </button>
    ))}
  </div>
)

const DataUpdateRow = ({ entry }: { entry: DataUpdate }) => {
  const { slug } = entry

  return (
    <article
      id={slug}
      data-data-entry
      className="scroll-mt-32 py-4 lg:scroll-mt-20">
      <time dateTime={entry.date} className="text-muted-foreground text-xs">
        {entry.label}
      </time>
      <h3 data-markdown-subheading className="mt-0.5 text-base font-semibold">
        <a
          href={`#${slug}`}
          className="group/link inline-flex items-center gap-2 hover:underline hover:underline-offset-4">
          {entry.title}
          <LinkIcon
            aria-hidden="true"
            className="text-muted-foreground size-4 opacity-0 transition-opacity group-hover/link:opacity-100 group-focus-visible/link:opacity-100"
          />
        </a>
      </h3>

      <ul className="mt-3 space-y-2">
        {entry.items.map((item, i) => (
          <li
            key={i}
            data-data-item
            data-kind={item.kind}
            className="flex flex-col items-start gap-2 sm:flex-row sm:gap-3">
            <span className="sm:w-24 sm:shrink-0 sm:pt-0.5">
              <KindBadge kind={item.kind} />
            </span>
            <span className="text-muted-foreground text-sm leading-6">
              <ChangelogLinkCheckProvider value={isKnownModulePath}>
                {item.text ? linkifyItemText(item) : item.content}
              </ChangelogLinkCheckProvider>
            </span>
          </li>
        ))}
      </ul>
    </article>
  )
}

interface Props {
  children?: ReactNode
  mobileNav?: ReactNode
}

const DataUpdatesContent = ({ children, mobileNav }: Props) => (
  <Container size="md">
    <div className="grid gap-8 lg:grid-cols-[minmax(0,48rem)_16rem] [&>*]:min-w-0">
      <div className="space-y-8">
        <div className="space-y-5">
          <Header
            title="Data updates"
            subtitle="Course, timetable, and exam schedule updates, including daily refreshes."
          />

          <ChangelogTabs active="data" />

          <DataUpdateFilters />
        </div>

        {mobileNav}

        <div className="space-y-8">
          {MONTHS.map(({ id, label, entries }) => (
            <section key={id} id={id} data-data-month className="scroll-mt-20">
              <div data-data-month-body className="space-y-3">
                <SectionHeading>
                  {label}{" "}
                  <span
                    data-data-count
                    className="text-muted-foreground text-sm font-normal">
                    {entries.length}{" "}
                    {entries.length === 1 ? "update" : "updates"}
                  </span>
                </SectionHeading>

                <div
                  className={cn(
                    cardVariants(),
                    "divide-border divide-y px-5 md:px-6"
                  )}>
                  {entries.map((entry) => (
                    <DataUpdateRow key={entry.slug} entry={entry} />
                  ))}
                </div>
              </div>
            </section>
          ))}

          <div className={cn(cardVariants(), "p-5 md:p-6")}>
            <time
              dateTime="2024-06-08"
              className="text-muted-foreground text-xs">
              8 Jun 2024
            </time>
            <p className="mt-1 text-base font-semibold">
              Start of public data tracking
            </p>
            <p className="text-muted-foreground mt-2 text-sm leading-6">
              <InlineCode>Hello World!</InlineCode> Public tracking of NTU
              course, timetable, and exam data updates begins here.
            </p>
          </div>

          <button
            type="button"
            data-data-back-to-top
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors">
            <ArrowUp className="size-4" />
            Back to the latest updates
          </button>
        </div>
      </div>

      <div className="min-w-0">{children}</div>
    </div>
  </Container>
)

export default DataUpdatesContent

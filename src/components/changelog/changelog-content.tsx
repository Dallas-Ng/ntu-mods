import { ArrowUp, Link as LinkIcon } from "lucide-react"

import {
  CHANGELOG,
  ChangelogLinkCheckProvider,
  getReleaseSlug,
  MONTHS,
  type ChangelogCategory,
  type ChangelogRelease
} from "@/config/changelog-data"
import { isKnownModulePath } from "@/lib/known-module-paths"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { InlineCode } from "@/components/ui/inline-code"
import Container from "@/components/container"
import Header, { SectionHeading } from "@/components/header"
import { NewBadge } from "@/components/new-dot"
import type { ChangelogHeading } from "@/components/changelog/changelog-toc"
import { ChangelogTabs } from "@/components/changelog/changelog-tabs"

type ChangelogFilterSlug =
  "all" | "features" | "improvements" | "fixes" | "content"

// Status colours for each category; Performance stays neutral.
const CATEGORY_STYLES: Record<ChangelogCategory, string> = {
  "New Feature": "bg-success-subtle text-success",
  Improvement: "bg-primary-subtle text-primary",
  "Bug Fix": "bg-destructive-subtle text-destructive",
  Content: "bg-warning-subtle text-warning",
  Data: "bg-warning-subtle text-warning",
  Performance: "bg-muted text-foreground"
}

const FILTER_GROUPS: {
  slug: ChangelogFilterSlug
  label: string
  categories: ChangelogCategory[] | null
  activeClass: string
}[] = [
  {
    slug: "all",
    label: "All",
    categories: null,
    activeClass: "bg-primary-subtle text-primary"
  },
  {
    slug: "features",
    label: "Features",
    categories: ["New Feature"],
    activeClass: CATEGORY_STYLES["New Feature"]
  },
  {
    slug: "improvements",
    label: "Improvements",
    categories: ["Improvement", "Performance"],
    activeClass: CATEGORY_STYLES.Improvement
  },
  {
    slug: "fixes",
    label: "Fixes",
    categories: ["Bug Fix"],
    activeClass: CATEGORY_STYLES["Bug Fix"]
  },
  {
    slug: "content",
    label: "Content",
    categories: ["Content"],
    activeClass: CATEGORY_STYLES.Content
  }
]

const categoryToFilterGroup = (category: ChangelogCategory): string => {
  const match = FILTER_GROUPS.find(
    (group) => group.categories?.includes(category) ?? false
  )
  return match ? match.slug : category.toLowerCase().replace(/\s+/g, "-")
}

// "Bug Fix" -> "bug-fix", kept on `data-category` for item metadata.
const categorySlug = (category: ChangelogCategory) =>
  category.toLowerCase().replace(/\s+/g, "-")

const PRODUCT_CHANGELOG: ChangelogRelease[] = CHANGELOG.flatMap((release) => {
  const items = release.items.filter((item) => item.category !== "Data")
  return items.length > 0 ? [{ ...release, items }] : []
})

const FILTER_INACTIVE_CLASS = "bg-muted text-foreground hover:bg-accent"

const FILTER_COUNTS: Record<ChangelogFilterSlug, number> = Object.fromEntries(
  FILTER_GROUPS.map((group) => [
    group.slug,
    PRODUCT_CHANGELOG.reduce(
      (total, release) =>
        total +
        release.items.filter(
          (item) =>
            group.categories === null ||
            group.categories.includes(item.category)
        ).length,
      0
    )
  ])
) as Record<ChangelogFilterSlug, number>

const getCategoryBadgeClassName = (category: ChangelogCategory) =>
  cn(
    "inline-flex h-6 w-fit items-center whitespace-nowrap rounded-full px-2 text-xs leading-none font-medium",
    CATEGORY_STYLES[category]
  )

const CategoryBadge = ({ category }: { category: ChangelogCategory }) => (
  <span data-markdown-label className={getCategoryBadgeClassName(category)}>
    {category}
  </span>
)

/**
 * The category filter. The page script swaps the active and inactive classes
 * (they travel as data attributes) and sets `aria-pressed`, so the buttons need
 * no React state.
 */
const ChangelogFilters = () => (
  <div className="flex flex-wrap gap-2">
    {FILTER_GROUPS.map((filter) => (
      <button
        key={filter.slug}
        type="button"
        data-changelog-filter={filter.slug}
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

const ChangelogReleaseSection = ({
  release
}: {
  release: ChangelogRelease
}) => {
  const slug = getReleaseSlug(release)

  return (
    <section
      id={slug}
      data-changelog-release
      className={cn(
        cardVariants(),
        "relative scroll-mt-32 p-5 md:p-6 lg:scroll-mt-20"
      )}>
      {/* The page script unhides this for releases newer than
          `changelog-last-seen`; the ids come from #changelog-ids. */}
      <span
        data-changelog-new-id={release.id}
        hidden
        className="absolute top-4 right-4 md:top-6 md:right-6">
        <NewBadge />
      </span>
      <p className="text-foreground text-sm">{release.date}</p>
      <h3 data-markdown-subheading className="mt-1 text-xl font-semibold">
        <a
          href={`#${slug}`}
          className="group/link inline-flex items-center gap-2 hover:underline hover:underline-offset-4">
          {release.title}
          <LinkIcon
            aria-hidden="true"
            className="text-muted-foreground size-4 opacity-0 transition-opacity group-hover/link:opacity-100 group-focus-visible/link:opacity-100"
          />
        </a>
      </h3>

      {release.note && (
        <p className="bg-background mt-4 rounded-lg px-3 py-2 text-sm">
          {release.note}
        </p>
      )}

      <ul className="divide-border mt-4 divide-y">
        {release.items.map((item, i) => (
          <li
            key={i}
            data-changelog-item
            data-category={categorySlug(item.category)}
            data-filter-group={categoryToFilterGroup(item.category)}
            className="flex flex-col items-start gap-2 py-3 first:pt-0 last:pb-0 md:flex-row md:gap-4">
            <span className="md:w-32 md:shrink-0 md:pt-0.5">
              <CategoryBadge category={item.category} />
            </span>
            <span className="text-muted-foreground text-sm leading-6">
              <ChangelogLinkCheckProvider value={isKnownModulePath}>
                {item.content}
              </ChangelogLinkCheckProvider>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// "17 Oct 2026" -> { id: "q4-2026", label: "Q4 2026", order: 20264 }.
// Parsed from the string rather than via Date so server and browser agree
// regardless of timezone.
const getQuarter = (date: string) => {
  const [, month, year] = date.split(" ")
  const quarter = Math.floor(MONTHS.indexOf(month.slice(0, 3)) / 3) + 1

  return {
    id: `q${quarter}-${year}`,
    label: `Q${quarter} ${year}`,
    order: Number(year) * 10 + quarter
  }
}

// Releases grouped newest quarter first. The category filter only hides cards
// (and the bodies of quarters it empties), so the sections keep their ids.
const QUARTERS = (() => {
  const quarters = new Map<
    string,
    { id: string; label: string; order: number; releases: ChangelogRelease[] }
  >()

  for (const release of PRODUCT_CHANGELOG) {
    const quarter = getQuarter(release.date)
    const group = quarters.get(quarter.id) ?? { ...quarter, releases: [] }
    group.releases.push(release)
    quarters.set(quarter.id, group)
  }

  return [...quarters.values()].sort((a, b) => b.order - a.order)
})()

/**
 * The "On this page" entries for each filter, keyed by its `?filter=` slug and
 * shared with the .astro page so its ChangelogToc islands can render them. Only
 * quarters with a matching update are listed, with the filtered count, so a
 * link never jumps to a quarter the filter has hidden. Precomputed here so the
 * islands never load the release notes themselves.
 */
export const changelogHeadingsByFilter: Record<string, ChangelogHeading[]> =
  Object.fromEntries(
    FILTER_GROUPS.map((group) => [
      group.slug,
      QUARTERS.flatMap(({ id, label, releases }) => {
        const count =
          group.categories === null
            ? releases.length
            : releases.filter((release) =>
                release.items.some(
                  (item) => group.categories?.includes(item.category) ?? false
                )
              ).length

        return count > 0
          ? [{ id, depth: 2, text: label, group: label.split(" ")[1], count }]
          : []
      })
    ])
  )

interface Props {
  /**
   * The "On this page" islands, passed in by the .astro page: `children` is the
   * desktop side nav, `mobileNav` (the `mobileNav` slot) the phone drawer,
   * placed before the releases as it was when React rendered the page. This
   * component has no interactivity of its own (the page script filters it), so
   * it stays a zero-JS static render and the islands hydrate independently.
   */
  children?: React.ReactNode
  mobileNav?: React.ReactNode
}

const ChangelogContent = ({ children, mobileNav }: Props) => (
  <Container size="md">
    <div className="grid gap-8 lg:grid-cols-[minmax(0,48rem)_16rem] [&>*]:min-w-0">
      <div className="space-y-8">
        <div className="space-y-5">
          <Header
            title="Changelog"
            subtitle="A simple record of recent NTUMods updates, fixes, and new features."
          />

          <ChangelogTabs active="product" />

          <ChangelogFilters />
        </div>

        {mobileNav}

        <div className="space-y-8">
          {QUARTERS.map(({ id, label, releases }) => (
            <section
              key={id}
              id={id}
              data-changelog-quarter
              className="scroll-mt-20">
              <div data-changelog-quarter-body className="space-y-3">
                <SectionHeading>
                  {label}{" "}
                  <span
                    data-changelog-count
                    className="text-muted-foreground text-sm font-normal">
                    {releases.length}{" "}
                    {releases.length === 1 ? "update" : "updates"}
                  </span>
                </SectionHeading>

                {releases.map((release) => (
                  <ChangelogReleaseSection key={release.id} release={release} />
                ))}
              </div>
            </section>
          ))}

          <div className={cn(cardVariants(), "p-5 md:p-6")}>
            <time
              dateTime="2023-12-18"
              className="text-muted-foreground text-xs">
              18 Dec 2023
            </time>
            <p className="mt-1 text-base font-semibold">
              Start of public changelog tracking
            </p>
            <p className="text-muted-foreground mt-2 text-sm leading-6">
              <InlineCode>Hello World!</InlineCode> Public tracking of NTUMods
              updates begins here.
            </p>
          </div>

          <button
            type="button"
            data-changelog-back-to-top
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

export default ChangelogContent

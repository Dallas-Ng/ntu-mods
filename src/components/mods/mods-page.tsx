"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { ChevronDown, Heart, LayoutGrid, List } from "lucide-react"

import type { AllModule } from "@/types/mods"
import { track } from "@/lib/analytics"
import {
  filterModules,
  filterModulesWithMatches,
  groupModules,
  parseFilterList
} from "@/lib/filter-modules"
import { formatCount } from "@/lib/format"
import { isBde, MODULE_LABELS } from "@/lib/module-labels"
import type { SearchMatch } from "@/lib/module-search"
import { getTopic, matchesTopic } from "@/lib/module-topics"
import { parseSearchIntent } from "@/lib/search-intent"
import { matchLandingPage } from "@/lib/landing-match"
import { latestSemester, latestYear } from "@/lib/semesters"
import { cn } from "@/lib/utils"
import { useAllModules } from "@/hooks/use-all-modules"
import { useFavourites } from "@/hooks/use-favourites"
import { useModsSearchParams } from "@/hooks/use-mods-search-params"
import { usePathname } from "@/hooks/use-pathname"
import { pushSearchParams, useSearchParams } from "@/hooks/use-search-params"
import { needsSearchIndex, useSearchIndex } from "@/hooks/use-search-index"
import { useSeasonIndexes } from "@/hooks/use-season-indexes"
import { useSettings } from "@/hooks/use-settings"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  CLAUDE_COLOUR,
  ClaudeIcon,
  OPENAI_COLOUR,
  OpenAIIcon
} from "@/components/brand-icons"
import Header, { SectionHeading } from "@/components/header"
import ModsEmptyCard from "@/components/mods/mods-empty-card"
import { ModsFilterChips } from "@/components/mods/mods-filter-chips"
import {
  ModsFilterButton,
  ModsFilterDrawer,
  ModsFilterPills,
  useFilterDrawer
} from "@/components/mods/mods-filter-mobile"
import {
  FILTER_KEYS,
  type FacetKey
} from "@/components/mods/mods-filter-shared"
import { ModsGroupBySelect } from "@/components/mods/mods-group-by-select"
import ModsSearchInput from "@/components/mods/mods-search-input"
import ModuleResult from "@/components/mods/mods-module-result"
import ModsLandingCard from "./mods-landing-card"
import ModsSearchIntent, {
  ModsSearchIntentChips,
  removeIntentPhrase
} from "@/components/mods/mods-search-intent"
import ShowMore from "@/components/mods/show-more"
import {
  ModuleCardDetailLoading,
  ModuleListRowLoading
} from "@/components/module-card"

const PAGE_SIZE = 100
const GROUP_DEFAULT_VISIBLE = 10
// As many cards as /mods prerenders (INITIAL_CARDS in mods/index.astro).
const LOADING_CARD_COUNT = 12
const LOADING_LIST_COUNT = 12
const CARD_GRID = "grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"

const ModsPage = ({ initialModules }: { initialModules?: AllModule[] }) => {
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const searchTerm = searchParams.get("searchTerm") ?? ""
  const moduleType = searchParams.get("moduleType") ?? "all"
  const moduleFaculty = searchParams.get("moduleFaculty") ?? "all"
  const moduleLevel = searchParams.get("moduleLevel") ?? "all"
  const moduleLabels = searchParams.get("moduleLabels") ?? "all"
  const currentOnly = searchParams.get("currentOnly") ?? "true"
  const favouritesOnly = searchParams.get("favouritesOnly") ?? "false"
  const moduleDay = searchParams.get("moduleDay") ?? "all"
  const moduleTimeStart = searchParams.get("moduleTimeStart") ?? "all"
  const moduleTimeEnd = searchParams.get("moduleTimeEnd") ?? "all"

  const year = latestYear
  const semester = latestSemester
  const nextYear = parseInt(year) + 1
  const { modules: allModules, isLoading } = useAllModules()
  const { modsViewMode, modsGroupBy, updateSettings } = useSettings()
  const { favouriteModules } = useFavourites()
  const { setValue: setFavouritesOnly } = useModsSearchParams(
    favouritesOnly,
    "favouritesOnly"
  )
  const [displayCount, setDisplayCount] = useState(PAGE_SIZE)
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())

  const intent = useMemo(() => parseSearchIntent(searchTerm), [searchTerm])
  const descriptions = useSearchIndex(intent.text)

  // A typed BDE or label counts as much as the same filter set from a pill.
  const landingMatch = useMemo(
    () =>
      matchLandingPage({
        moduleTypes: intent.moduleType
          ? [intent.moduleType]
          : parseFilterList(moduleType),
        labels: [...parseFilterList(moduleLabels), ...intent.moduleLabels],
        topic: intent.topic,
        searchText: intent.text
      }),
    [intent, moduleType, moduleLabels]
  )

  const urlDays = useMemo(
    () =>
      moduleDay !== "all"
        ? moduleDay
            .split(",")
            .map(Number)
            .filter((d) => d >= 1 && d <= 7)
        : undefined,
    [moduleDay]
  )
  // "no Friday" means every other day. With a URL day filter, the two narrow
  // each other: "Friday" plus "not Friday" leaves nothing.
  const allowedDays = useMemo(
    () =>
      intent.excludeDays.length > 0
        ? (urlDays ?? [1, 2, 3, 4, 5, 6, 7]).filter(
            (day) => !intent.excludeDays.includes(day)
          )
        : urlDays,
    [urlDays, intent.excludeDays]
  )
  const timeStart =
    moduleTimeStart !== "all" ? parseInt(moduleTimeStart) : undefined
  const timeEnd = moduleTimeEnd !== "all" ? parseInt(moduleTimeEnd) : undefined

  // Day/time filters are the only thing here that reads the (1 MB+) season
  // index file, so only fetch it once one is set, including one parsed from the
  // search box.
  const { indexes } = useSeasonIndexes(
    year,
    semester,
    allowedDays !== undefined ||
      timeStart !== undefined ||
      timeEnd !== undefined
  )

  const hasActiveFilters =
    searchTerm !== "" ||
    favouritesOnly === "true" ||
    moduleType !== "all" ||
    moduleFaculty !== "all" ||
    moduleLevel !== "all" ||
    moduleLabels !== "all" ||
    currentOnly === "false" ||
    moduleDay !== "all" ||
    moduleTimeStart !== "all" ||
    moduleTimeEnd !== "all"

  const clearAllFilters = () => {
    const params = new URLSearchParams(searchParams.toString())
    FILTER_KEYS.forEach((k) => params.delete(k))
    pushSearchParams(pathname, params.toString())
    track("mods_filter_cleared", { filter_type: "all" })
  }

  const setViewMode = useCallback(
    (mode: "cards" | "list") => {
      updateSettings({ modsViewMode: mode })
      track("mods_view_changed", { view: mode })
    },
    [updateSettings]
  )

  // The intent's filter parts are applied on top of the URL filters without
  // rewriting the URL: the search box stays as typed, so any part can be
  // removed from its chip.
  const intentModules = useMemo(() => {
    let list = allModules
    if (intent.moduleType === "GLOAD") list = list.filter((m) => isBde(m))

    if (intent.moduleLabels.length > 0) {
      const tests = MODULE_LABELS.filter((label) =>
        intent.moduleLabels.includes(label.id)
      ).map((label) => label.test)
      list = list.filter((m) => tests.every((test) => test(m)))
    }

    if (intent.au !== undefined) {
      list = list.filter((m) => parseFloat(m.au) === intent.au)
    }

    const topic = intent.topic ? getTopic(intent.topic) : undefined
    if (topic) {
      list = list.filter((m) => {
        if (topic.scope === "bde" && !isBde(m)) return false
        const entry = descriptions?.[m.code]
        return matchesTopic(
          topic,
          m.code,
          entry?.[0] || m.title,
          entry?.[1] ?? ""
        )
      })
    }

    return list
  }, [allModules, intent, descriptions])

  const filterOpts = useMemo(
    () => ({
      searchTerm: intent.text,
      moduleType,
      moduleFaculty,
      moduleLevel,
      moduleLabels,
      currentOnly: currentOnly === "true",
      favouritesOnly: favouritesOnly === "true",
      favouriteModules,
      allowedDays,
      timeStart,
      timeEnd,
      indexes,
      descriptions
    }),
    [
      intent.text,
      moduleType,
      moduleFaculty,
      moduleLevel,
      moduleLabels,
      currentOnly,
      favouritesOnly,
      favouriteModules,
      allowedDays,
      timeStart,
      timeEnd,
      indexes,
      descriptions
    ]
  )

  const { modules: filteredModules, matchedBy } = useMemo(() => {
    // A URL day filter can contradict "not on <day>", which leaves no day at
    // all; filterModules treats an empty list as "no filter", so say so here.
    if (allowedDays !== undefined && allowedDays.length === 0) {
      return { modules: [] as AllModule[], matchedBy: {} }
    }
    return filterModulesWithMatches(intentModules, filterOpts)
  }, [intentModules, filterOpts, allowedDays])

  // Facet counts are expensive (a full filter pass each), and the facet lists
  // ask for the same counts on every render. Cache them per (filterOpts,
  // option) so each is computed at most once and then read. A change to the
  // modules or the filters starts a fresh cache.
  const facetCache = useMemo(() => {
    const counts = new Map<string, number>()
    return { intentModules, filterOpts, counts }
  }, [intentModules, filterOpts])

  const countOption = useCallback(
    (key: FacetKey, value: string) => {
      const cacheKey = `${key}\u0000${value}`
      const cached = facetCache.counts.get(cacheKey)
      if (cached !== undefined) return cached
      const count = filterModules(facetCache.intentModules, {
        ...facetCache.filterOpts,
        [key]: value
      }).length
      facetCache.counts.set(cacheKey, count)
      return count
    },
    [facetCache]
  )

  const filterDrawer = useFilterDrawer()
  const filterProps = {
    moduleType,
    moduleFaculty,
    moduleLevel,
    moduleDay,
    moduleTimeStart,
    moduleTimeEnd,
    currentOnly,
    countOption,
    resultCount: filteredModules.length,
    onClearAll: hasActiveFilters ? clearAllFilters : undefined
  }

  const displayedModules = useMemo(
    () => filteredModules.slice(0, displayCount),
    [filteredModules, displayCount]
  )

  const groupedModules = useMemo(
    () =>
      modsGroupBy !== "none"
        ? groupModules(filteredModules, modsGroupBy)
        : null,
    [filteredModules, modsGroupBy]
  )

  const hasMore = displayCount < filteredModules.length
  const moduleCountLabel = `${formatCount(filteredModules.length)} ${
    filteredModules.length === 1 ? "module" : "modules"
  }`

  // The event wants one value per search, not one per result, so use the most
  // common match among the results ("none" when nothing matched a field).
  const searchMatchedBy = useMemo<SearchMatch | "none">(() => {
    const counts: Partial<Record<SearchMatch, number>> = {}
    for (const m of filteredModules) {
      const match = matchedBy[m.code]
      if (match) counts[match] = (counts[match] ?? 0) + 1
    }
    let best: SearchMatch | "none" = "none"
    let bestCount = 0
    for (const [match, count] of Object.entries(counts)) {
      if (count > bestCount) {
        best = match as SearchMatch
        bestCount = count
      }
    }
    return best
  }, [filteredModules, matchedBy])

  const resultPositions = useMemo(
    () => new Map(filteredModules.map((m, i) => [m.code, i + 1])),
    [filteredModules]
  )

  // Hold the search event until a description search has loaded, so its count
  // is the final one rather than the title-only results shown for a moment.
  const searchIndexPending =
    needsSearchIndex(intent.text) && descriptions === undefined
  const resultsReady = !isLoading && !searchIndexPending

  const lastOfferedMatch = useMemo(() => {
    if (
      currentOnly !== "true" ||
      searchTerm.trim() === "" ||
      !resultsReady ||
      filteredModules.length > 0 ||
      (allowedDays !== undefined && allowedDays.length === 0)
    ) {
      return undefined
    }
    return filterModulesWithMatches(intentModules, {
      ...filterOpts,
      currentOnly: false
    }).modules.sort((a, b) =>
      // The most recent offering is the useful one to name ("was last offered
      // in ..."), not the first code in the list.
      `${b.latestYear ?? ""};${b.latestSemester ?? ""}`.localeCompare(
        `${a.latestYear ?? ""};${a.latestSemester ?? ""}`
      )
    )[0]
  }, [
    currentOnly,
    searchTerm,
    resultsReady,
    filteredModules.length,
    allowedDays,
    intentModules,
    filterOpts
  ])

  const removeIntentChip = (chipId: string) => {
    const next = removeIntentPhrase(searchTerm, chipId)
    const params = new URLSearchParams(searchParams.toString())
    if (next) params.set("searchTerm", next)
    else params.delete("searchTerm")
    pushSearchParams(pathname, params.toString())
    track("mod_search_intent_removed", { chip: chipId })
  }

  const intentChips = (
    <ModsSearchIntentChips intent={intent} onRemove={removeIntentChip} />
  )

  const showAllSemesters = () => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("currentOnly", "false")
    pushSearchParams(pathname, params.toString())
    track("mod_search_widened", { search_term: searchTerm })
  }

  const trackResultClick = (code: string) => {
    if (!searchTerm.trim()) return
    track("mod_search_result_clicked", {
      search_term: searchTerm,
      position: resultPositions.get(code) ?? 1,
      code,
      matched_by: matchedBy[code] ?? "none"
    })
  }

  useEffect(() => {
    setDisplayCount(PAGE_SIZE)
    setExpandedGroups(new Set())
  }, [
    searchTerm,
    moduleType,
    moduleFaculty,
    moduleLevel,
    currentOnly,
    favouritesOnly,
    modsGroupBy,
    moduleDay,
    moduleTimeStart,
    moduleTimeEnd
  ])

  return (
    <div className="relative space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Header
          title="NTU modules"
          subtitle={`AY${year}/${nextYear} Semester ${semester}`}
        />
        {/* The card sits under a long list, so few would scroll to it. */}
        <a
          href="#assistant-cta"
          className="group bg-muted hover:bg-accent focus-visible:ring-ring/50 flex h-10 shrink-0 items-center gap-2 rounded-full pr-4 pl-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px]">
          <span className="flex -space-x-1" aria-hidden>
            {[
              { Icon: ClaudeIcon, colour: CLAUDE_COLOUR },
              { Icon: OpenAIIcon, colour: OPENAI_COLOUR }
            ].map(({ Icon, colour }) => (
              <span
                key={colour}
                className="ring-muted group-hover:ring-accent grid size-7 place-items-center rounded-full text-white ring-2 transition-shadow"
                style={{ background: colour }}>
                <Icon className="size-4" />
              </span>
            ))}
          </span>
          <span className="sm:hidden">Ask AI</span>
          <span className="max-sm:hidden">Ask Claude or ChatGPT</span>
        </a>
      </div>

      <div className="flex w-full flex-col gap-2">
        <div className="flex gap-2">
          <ModsSearchInput
            paramsValue={searchTerm}
            resultCount={filteredModules.length}
            matchedBy={searchMatchedBy}
            resultsReady={resultsReady}
          />
          <Button
            variant="outline"
            size="sm"
            className={cn(
              "h-9 w-9 shrink-0 gap-1.5 sm:w-auto",
              favouritesOnly === "true" && "bg-secondary"
            )}
            onClick={() =>
              setFavouritesOnly(favouritesOnly === "true" ? "false" : "true")
            }
            aria-pressed={favouritesOnly === "true"}
            aria-label="Favourites only">
            <Heart
              className={`size-4 ${favouritesOnly === "true" ? "fill-rose-500 text-rose-500" : ""}`}
            />
            <span className="hidden sm:inline">Favourites</span>
          </Button>
          <ModsFilterButton drawer={filterDrawer} {...filterProps} />
        </div>

        <ModsFilterChips {...filterProps} leading={intentChips} />
        <ModsFilterPills
          drawer={filterDrawer}
          {...filterProps}
          leading={intentChips}
        />
        <ModsFilterDrawer drawer={filterDrawer} {...filterProps} />
        <ModsSearchIntent intent={intent} />
      </div>

      {landingMatch && favouritesOnly !== "true" && (
        <ModsLandingCard page={landingMatch} />
      )}

      {!isLoading && filteredModules.length === 0 && (
        <ModsEmptyCard
          searchTerm={searchTerm}
          currentSemesterLabel={`Semester ${semester}`}
          lastOffered={lastOfferedMatch}
          onShowAllSemesters={showAllSemesters}
          onReset={clearAllFilters}
        />
      )}

      {/* Always mounted so screen readers announce each change of the count. */}
      <p role="status" className="sr-only">
        {!isLoading && moduleCountLabel}
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 pt-1 pb-1 sm:flex sm:justify-between">
        <div className="min-w-0 sm:flex sm:items-center sm:gap-3">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-sm whitespace-nowrap">
              Group by
            </span>
            <ModsGroupBySelect />
          </div>

          {/* Both count slots are rendered before the modules arrive and only
              hidden visually, so the toolbar keeps its height and the results
              below never shift when the count appears (CLS). */}
          <p
            aria-hidden
            className={cn(
              "text-muted-foreground hidden text-sm whitespace-nowrap tabular-nums sm:block",
              (isLoading || filteredModules.length === 0) && "invisible"
            )}>
            {moduleCountLabel}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant={modsViewMode === "cards" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("cards")}
            aria-pressed={modsViewMode === "cards"}
            aria-label="Card view">
            <LayoutGrid className="size-4" />
          </Button>
          <Button
            variant={modsViewMode === "list" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setViewMode("list")}
            aria-pressed={modsViewMode === "list"}
            aria-label="List view">
            <List className="size-4" />
          </Button>
        </div>
        <p
          aria-hidden
          className={cn(
            "text-muted-foreground col-start-1 text-sm whitespace-nowrap tabular-nums sm:hidden",
            (isLoading || filteredModules.length === 0) && "invisible"
          )}>
          {moduleCountLabel}
        </p>
      </div>

      {/* translate="no": in-page translation wraps text nodes, so React fails
          with removeChild NotFoundError when search swaps results (issue #334) */}
      {/* While loading, the results hold at least a screen, so the sections
          below stay out of view instead of being pushed down by the list. */}
      <div translate="no" className={cn(isLoading && "min-h-svh")}>
        <ModuleResults
          isLoading={isLoading}
          grouped={modsGroupBy !== "none"}
          // Prerendered first cards of the default view, shown instead of
          // skeletons until the full list arrives. Only valid for the default
          // view: any URL filter makes them the wrong results.
          initialModules={
            hasActiveFilters ||
            favouritesOnly === "true" ||
            modsGroupBy !== "none"
              ? undefined
              : initialModules
          }
          viewMode={modsViewMode}
          groupedModules={groupedModules}
          displayedModules={displayedModules}
          expandedGroups={expandedGroups}
          onToggleGroup={(key) =>
            setExpandedGroups((prev) => {
              const next = new Set(prev)
              if (!next.delete(key)) next.add(key)
              return next
            })
          }
          searchTerm={intent.text}
          onResultClick={trackResultClick}
          year={year}
          semester={semester}
        />
      </div>

      {!isLoading && hasMore && modsGroupBy === "none" && (
        <ShowMore
          shown={displayedModules.length}
          total={filteredModules.length}
          onClick={() => setDisplayCount((c) => c + PAGE_SIZE)}
        />
      )}
    </div>
  )
}

interface ModuleResultsProps {
  isLoading: boolean
  /** Results will be grouped once they load. */
  grouped: boolean
  initialModules?: AllModule[]
  viewMode: "cards" | "list"
  groupedModules: ReturnType<typeof groupModules> | null
  displayedModules: AllModule[]
  expandedGroups: Set<string>
  onToggleGroup: (key: string) => void
  searchTerm: string
  onResultClick: (code: string) => void
  year: string
  semester: string
}

function ModuleResults({
  isLoading,
  grouped,
  initialModules,
  viewMode,
  groupedModules,
  displayedModules,
  expandedGroups,
  onToggleGroup,
  searchTerm,
  onResultClick,
  year,
  semester
}: ModuleResultsProps) {
  // Clicks on a card's buttons (favourite, add to timetable) are not result
  // clicks; the stretched title link and the row itself are.
  const resultClick = (code: string) => (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return
    onResultClick(code)
  }

  function renderModules(modules: AllModule[], footer?: React.ReactNode) {
    return viewMode === "cards" ? (
      <div className="space-y-3">
        <div className={CARD_GRID}>
          {modules.map((m, i) => (
            <div key={i} className="contents" onClick={resultClick(m.code)}>
              <ModuleResult
                module={m}
                viewMode={viewMode}
                searchTerm={searchTerm}
                year={year}
                semester={semester}
              />
            </div>
          ))}
        </div>
        {footer}
      </div>
    ) : (
      <div className={cn(cardVariants(), "overflow-hidden")}>
        {modules.map((m, i) => (
          <div
            key={i}
            className="border-background border-b-2 last:border-b-0"
            onClick={resultClick(m.code)}>
            <ModuleResult
              module={m}
              viewMode={viewMode}
              searchTerm={searchTerm}
              year={year}
              semester={semester}
            />
          </div>
        ))}
        {footer && <div className="p-2">{footer}</div>}
      </div>
    )
  }

  if (isLoading && initialModules) return renderModules(initialModules)

  if (isLoading) {
    const placeholders =
      viewMode === "cards" ? (
        <div className={CARD_GRID}>
          {Array.from({ length: LOADING_CARD_COUNT }).map((_, i) => (
            <ModuleCardDetailLoading key={i} />
          ))}
        </div>
      ) : (
        <div className={cn(cardVariants(), "overflow-hidden")}>
          {Array.from({ length: LOADING_LIST_COUNT }).map((_, i) => (
            <div
              key={i}
              className="border-background border-b-2 last:border-b-0">
              <ModuleListRowLoading />
            </div>
          ))}
        </div>
      )
    // Grouped results open with a group heading: hold its 24px line too.
    return grouped ? (
      <div className="space-y-2">
        <div aria-hidden className="flex h-6 items-center">
          <Skeleton className="h-4 w-40" />
        </div>
        {placeholders}
      </div>
    ) : (
      placeholders
    )
  }

  if (groupedModules) {
    return (
      <div className="space-y-6">
        {groupedModules.map(({ key, label, modules }) => {
          const isExpanded = expandedGroups.has(key)
          const visible = isExpanded
            ? modules
            : modules.slice(0, GROUP_DEFAULT_VISIBLE)
          const hidden = modules.length - GROUP_DEFAULT_VISIBLE
          // Stays mounted after expanding (as "Show fewer") so focus is kept.
          const footer =
            hidden > 0 ? (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                aria-expanded={isExpanded}
                onClick={() => onToggleGroup(key)}>
                <ChevronDown
                  className={cn("size-4", isExpanded && "rotate-180")}
                />
                {isExpanded ? "Show fewer" : `See ${formatCount(hidden)} more`}
              </Button>
            ) : undefined

          return (
            <div key={key} className="space-y-2">
              <SectionHeading as="h3">
                {label}{" "}
                <span className="text-muted-foreground">
                  ({modules.length})
                </span>
              </SectionHeading>
              {renderModules(visible, footer)}
            </div>
          )
        })}
      </div>
    )
  }

  return renderModules(displayedModules)
}

export default ModsPage

import type { AllModule } from "@/types/mods"
import { MODULE_CATEGORY } from "@/lib/module-constants"
import { getModuleLabels, isBde } from "@/lib/module-labels"
import { getModuleUrl, getModuleVersionUrl } from "@/lib/module-url"
import { cn } from "@/lib/utils"
import { cardVariants, chipBase, controlOnCard } from "@/components/ui/card"
import ModsAddToTimetableButton from "@/components/mods/mods-add-to-timetable-button"
import ModsFavouriteButton from "@/components/mods/mods-favourite-button"
import { ModuleLabelChips } from "@/components/mods/module-label-chips"

import { Skeleton } from "./ui/skeleton"

function highlightText(text: string, query: string) {
  if (!query) return <>{text}</>
  const idx = text.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return <>{text}</>
  return (
    <>
      {text.slice(0, idx)}
      <mark className="text-foreground bg-transparent font-semibold not-italic">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  )
}

// AllModule, not DbModule: these render from the modules.json list payload,
// which now carries only the fields the list view actually reads.
interface ModuleCardDetailProps {
  code: string
  moduleData: AllModule
  searchTerm?: string
  /** Both are needed for the action buttons; omit for a static card. */
  year?: string
  semester?: string
  /** Landing page path, forwarded to analytics on module add. */
  landingPage?: string
}

function getHref(moduleData: AllModule, code: string) {
  const isCurrentSemester = moduleData.isCurrentSemester !== false
  return isCurrentSemester ||
    !moduleData.latestYear ||
    !moduleData.latestSemester
    ? getModuleUrl(code)
    : getModuleVersionUrl(
        code,
        moduleData.latestYear,
        moduleData.latestSemester
      )
}

const lastOffered = (m: AllModule) =>
  m.latestYear
    ? `Last offered AY${m.latestYear.slice(2)}/${String(parseInt(m.latestYear) + 1).slice(2)}`
    : "Not offered"

/** A BDE badge only when NTU offers the module as one. */
const cardCategories = (moduleData: AllModule) =>
  (moduleData.categories ?? []).filter(
    (category) => category !== "GLOAD" || isBde(moduleData)
  )

/** The quiet icon actions a card or list row carries. */
const ModuleActions = ({
  code,
  year,
  semester,
  isCurrentSemester,
  landingPage
}: {
  code: string
  year: string
  semester: string
  isCurrentSemester: boolean
  landingPage?: string
}) => (
  <>
    {isCurrentSemester && (
      <ModsAddToTimetableButton
        moduleKey={code}
        year={year}
        semester={semester}
        landingPage={landingPage}
        showText={false}
        triggerClassName={cn(
          controlOnCard,
          "text-muted-foreground size-8 rounded-full p-0 motion-safe:enabled:active:scale-[0.96]"
        )}
        triggerVariant="ghost"
      />
    )}
    <ModsFavouriteButton
      moduleKey={code}
      className={cn(
        controlOnCard,
        "size-8 rounded-full motion-safe:enabled:active:scale-[0.96]"
      )}
    />
  </>
)

export const ModuleCardDetail = ({
  code,
  moduleData,
  searchTerm = "",
  year,
  semester
}: ModuleCardDetailProps) => {
  const isCurrentSemester = moduleData.isCurrentSemester !== false
  const categories = cardCategories(moduleData)
  const faculty = moduleData.faculty ?? ""

  return (
    <div
      className={cn(
        cardVariants({ interactive: true }),
        "group relative isolate flex min-h-32 flex-col p-4"
      )}>
      <a
        href={getHref(moduleData, code)}
        className="flex min-w-0 flex-1 flex-col pr-20 after:absolute after:inset-0 after:rounded-2xl">
        <div className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
          <span className="shrink-0 font-mono">
            {highlightText(code, searchTerm)}
          </span>
          {moduleData.au && (
            <span className="shrink-0">· {moduleData.au} AU</span>
          )}
          {faculty && <span className="truncate">· {faculty}</span>}
        </div>
        <p className="mt-1 line-clamp-2 text-base leading-snug font-semibold tracking-tight">
          {highlightText(moduleData.title, searchTerm)}
        </p>
        <div className="mt-auto flex flex-wrap gap-1 pt-3 text-xs">
          {!isCurrentSemester && (
            <span className={cn(chipBase, "bg-muted text-foreground")}>
              {lastOffered(moduleData)}
            </span>
          )}
          {categories.map((category, i) => (
            <span
              key={i}
              className={cn(
                chipBase,
                "text-muted-foreground",
                isCurrentSemester ? "bg-background" : "bg-muted"
              )}>
              {MODULE_CATEGORY[category]}
            </span>
          ))}
          {/* z-10 lifts the chips above the card link's after overlay, so
              their tooltips open on hover as well as on focus. */}
          <ModuleLabelChips
            labels={getModuleLabels(moduleData)}
            module={moduleData}
            className="relative z-10"
            chipClassName={isCurrentSemester ? "bg-background" : "bg-muted"}
          />
        </div>
      </a>

      {/* Quiet icon actions above the full-card link; labelled via title/aria */}
      {year && semester && (
        <div className="absolute top-3 right-3 z-10 flex gap-1.5">
          <ModuleActions
            code={code}
            year={year}
            semester={semester}
            isCurrentSemester={isCurrentSemester}
          />
        </div>
      )}
    </div>
  )
}

// The loading card and row copy the real ones' line boxes (a 16px meta line,
// 22px title lines, 20px chips, two 32px actions), so each block sits where
// its content lands and nothing moves when the modules arrive.
const ActionsLoading = () => (
  <>
    <Skeleton className="size-8 rounded-full" />
    <Skeleton className="size-8 rounded-full" />
  </>
)

export const ModuleCardDetailLoading = () => (
  <div
    aria-hidden
    className={cn(cardVariants(), "relative flex min-h-32 flex-col p-4")}>
    <div className="flex h-4 items-center pr-20">
      <Skeleton className="h-3 w-32" />
    </div>
    <div className="mt-1 pr-20">
      <div className="flex h-5.5 items-center">
        <Skeleton className="h-4 w-full" />
      </div>
      <div className="flex h-5.5 items-center">
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
    <div className="mt-auto flex gap-1 pt-3">
      <Skeleton className="h-5 w-11 rounded-full" />
      <Skeleton className="h-5 w-11 rounded-full" />
    </div>
    <div className="absolute top-3 right-3 flex gap-1.5">
      <ActionsLoading />
    </div>
  </div>
)

export const ModuleListRow = ({
  code,
  moduleData,
  searchTerm = "",
  year,
  semester,
  landingPage
}: ModuleCardDetailProps) => {
  const isCurrentSemester = moduleData.isCurrentSemester !== false
  const categories = cardCategories(moduleData)
  const faculty = moduleData.faculty ?? ""
  const categoryChips = categories.map((category, i) => (
    <span key={i} className={cn(chipBase, "bg-background")}>
      {MODULE_CATEGORY[category]}
    </span>
  ))
  const labelChips = (
    <ModuleLabelChips
      labels={getModuleLabels(moduleData)}
      module={moduleData}
      className="relative z-10"
      chipClassName="bg-background"
    />
  )

  return (
    <div className="hover:bg-accent isolate flex overflow-hidden transition-colors">
      {/* Left: navigable link area */}
      <a
        href={getHref(moduleData, code)}
        className="flex min-w-0 flex-1 flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
        <span className="text-muted-foreground shrink-0 font-mono text-xs sm:w-20 sm:text-sm">
          {highlightText(code, searchTerm)}
        </span>

        <span className="w-full min-w-0 flex-1 truncate text-sm">
          {highlightText(moduleData.title, searchTerm)}
        </span>

        {!isCurrentSemester && (
          <span
            className={cn(
              chipBase,
              "bg-muted text-foreground w-fit shrink-0 text-xs sm:hidden"
            )}>
            {lastOffered(moduleData)}
          </span>
        )}

        {/* Below sm the inline chip row is hidden, so the categories and the
            exam and prerequisite icons wrap under the title instead. */}
        <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-1 text-xs sm:hidden">
          {categoryChips}
          {labelChips}
        </div>

        <div className="text-muted-foreground hidden shrink-0 items-center gap-1 text-xs sm:flex">
          {!isCurrentSemester && (
            <span className={cn(chipBase, "bg-muted text-foreground")}>
              {lastOffered(moduleData)}
            </span>
          )}
          {categoryChips}
          {labelChips}
        </div>

        <span className="text-muted-foreground hidden shrink-0 text-xs sm:block">
          {moduleData.au && `${moduleData.au} AU`}
        </span>

        <span className="text-muted-foreground hidden w-10 shrink-0 text-right text-xs sm:block">
          {faculty}
        </span>
      </a>

      {/* Right: separate icon buttons */}
      {year && semester && (
        <div className="flex shrink-0 items-center gap-1.5 pr-3">
          <ModuleActions
            code={code}
            year={year}
            semester={semester}
            isCurrentSemester={isCurrentSemester}
            landingPage={landingPage}
          />
        </div>
      )}
    </div>
  )
}

export const ModuleListRowLoading = () => (
  <div aria-hidden className="flex">
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex h-4 shrink-0 items-center sm:h-5 sm:w-20">
        <Skeleton className="h-3 w-14 sm:h-4 sm:w-16" />
      </div>
      <div className="flex h-5 w-full min-w-0 shrink-0 items-center sm:w-auto sm:flex-1">
        <Skeleton className="h-4 w-3/4 sm:w-2/5" />
      </div>
      {/* Below sm the chips wrap under the title, as in the real row. */}
      <div className="mt-1 flex gap-1 sm:hidden">
        <Skeleton className="h-5 w-11 rounded-full" />
      </div>
      <div className="hidden shrink-0 gap-1 sm:flex">
        <Skeleton className="h-5 w-11 rounded-full" />
        <Skeleton className="h-5 w-11 rounded-full" />
      </div>
      <Skeleton className="hidden h-3 w-12 shrink-0 sm:block" />
      <div className="hidden w-10 shrink-0 justify-end sm:flex">
        <Skeleton className="h-3 w-8" />
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-1.5 pr-3">
      <ActionsLoading />
    </div>
  </div>
)

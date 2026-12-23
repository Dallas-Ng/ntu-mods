import { TABLE_SETTINGS } from "@/config/table-settings"
import { formatRemarks, formatTitle } from "@/lib/format"
import {
  generateTimetableMatrix,
  getFirstTsIndex
} from "@/lib/generate-timetable-matrix"
import { getIndexType } from "@/lib/get-index-type"
import { getIndexTypeStyle } from "@/lib/get-index-type-style"
import {
  breadcrumbListJsonLd,
  courseInstanceJsonLd,
  serializeJsonLd
} from "@/lib/json-ld"
import {
  MODULE_CATEGORY,
  STARS_TIMESLOTS,
  TRUN_DAY_MAP
} from "@/lib/module-constants"
import { getModuleUrl, getModuleVersionUrl } from "@/lib/module-url"
import { moduleImageAlt, offeringImageUrl } from "@/lib/og/image-url"
import { formatAcademicYear, termNameLong } from "@/lib/semesters"
import type { ModuleOffering } from "@/lib/server/db/repo"
import { cn } from "@/lib/utils"

export type OfferingPageProps = ModuleOffering & {
  code: string
  year: string
  semester: string
}

export interface OfferingHeadMeta {
  title: string
  description: string
  canonical: string
  markdownFor: string
  ogImage: string
  ogImageAlt: string
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  "'": "&#39;",
  '"': "&quot;"
}

/** Escapes text the way Astro does in text positions. */
export const escapeHtml = (value: unknown): string =>
  value == null
    ? ""
    : String(value).replace(/[&<>'"]/g, (char) => HTML_ESCAPES[char])

/** Escapes an attribute value the way Astro's runtime does. */
export const escapeAttr = (value: unknown): string => {
  if (value == null) return ""
  const text = String(value)
  if (!text.includes("&") && !text.includes('"')) return text
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
}

const attr = (name: string, value: unknown): string =>
  ` ${name}="${escapeAttr(value)}"`

export function getOfferingHeadMeta(
  props: OfferingPageProps
): OfferingHeadMeta {
  const { code, year, semester, moduleData, canonicalToLatest } = props
  const semName = termNameLong(semester)
  return {
    title: `${code} ${moduleData.title} | ${formatAcademicYear(year)} ${semName}`,
    description: `View the ${formatAcademicYear(year, "full")} ${semName} record for ${code} ${moduleData.title}, including module details, index schedules, class times, venues, and exams.`,
    canonical: canonicalToLatest
      ? getModuleUrl(code)
      : getModuleVersionUrl(code, year, semester),
    markdownFor: getModuleVersionUrl(code, year, semester),
    ogImage: offeringImageUrl(props),
    ogImageAlt: moduleImageAlt(moduleData)
  }
}

// Static twins of the class strings built by Alert, AlertTitle,
// AlertDescription and TextLink; rendering the React components here only to
// throw the markup away was most of the per-offering server cost.
export const alertWarningClass = cn(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  "bg-warning-subtle text-warning *:data-[slot=alert-description]:text-current"
)
export const alertWarningLargeClass = cn(alertWarningClass, "py-4 text-base")
export const alertTitleClass = cn(
  "col-start-2 line-clamp-1 min-h-4 font-medium tracking-tight",
  "line-clamp-none text-base font-semibold"
)
const alertDescriptionClass =
  "text-muted-foreground col-start-2 grid justify-items-start gap-1 text-sm [&_p]:leading-relaxed"
const alertDescriptionBlockClass = cn(alertDescriptionClass, "block text-sm")
const alertDescriptionBlockOnlyClass = cn(alertDescriptionClass, "block")
// Mirrors textLinkVariants({ variant: "muted" }) from ui/text-link without
// loading React and lucide-react into the plain Node worker.
const mutedArrowLinkClass = cn(
  "transition-colors hover:text-foreground underline underline-offset-2",
  "group inline-flex items-center gap-1"
)
const headerClass = cn("space-y-3", "mt-2")
const sectionHeadingClass = cn(
  "scroll-mt-28 font-semibold",
  "text-xl tracking-tight"
)

const CELL_BASE =
  "relative flex w-full items-center rounded-lg p-[0.25rem] text-left break-words md:p-[var(--cell-padding)] h-full opacity-[calc(var(--cell-block-opacity,1)*var(--cell-state-opacity,1))]"
const fadeLeftClass =
  "pointer-events-none absolute inset-y-0 left-0 z-10 w-12 transition-opacity duration-200 motion-reduce:transition-none opacity-0"
const fadeRightClass =
  "pointer-events-none absolute inset-y-0 right-0 z-10 flex w-14 items-center justify-end pr-1 transition-opacity duration-200 motion-reduce:transition-none opacity-0"

const CLASSES = {
  alertWarningClass,
  alertWarningLargeClass,
  alertTitleClass,
  alertDescriptionBlockClass,
  alertDescriptionBlockOnlyClass,
  mutedArrowLinkClass,
  headerClass,
  sectionHeadingClass,
  alertSvg: "lucide lucide-triangle-alert",
  arrowSvg:
    "lucide lucide-arrow-right size-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none",
  crumbSvg: "lucide lucide-chevron-right size-4 shrink-0",
  breadcrumbs:
    "text-muted-foreground flex max-w-full min-w-0 items-center gap-1 overflow-x-auto pb-1 text-sm whitespace-nowrap",
  crumbLink:
    "hover:text-secondary-foreground max-w-[16rem] shrink-0 truncate transition-colors sm:max-w-none",
  crumbCurrent: "min-w-0 truncate",
  layout: "mt-4 flex flex-col gap-6 xl:flex-row",
  mainColumn: "w-full xl:w-3/6",
  tableColumn: "h-fit w-full xl:w-3/6",
  title: "text-3xl leading-[1] font-semibold break-words",
  semester: "text-muted-foreground",
  description: "mt-4 text-sm leading-relaxed",
  dataTable: "data-table",
  categories: "flex flex-wrap gap-1",
  category: "bg-muted rounded-full px-2 py-0 text-xs",
  indexSection: "mt-10 space-y-2",
  emptyIndexes: "bg-muted rounded-2xl p-5 text-center text-sm",
  emptyIndexesText: "text-muted-foreground",
  relative: "relative",
  overflow: "overflow-x-auto",
  tableBase: "w-full text-[0.6rem] lg:text-xs",
  tableAuto: "table-auto",
  tableFixed: "table-fixed",
  timeslot: TABLE_SETTINGS.TIMESLOT_CLASS,
  cellTd: "relative p-1",
  cellBase: CELL_BASE,
  fadeLeft: fadeLeftClass,
  fadeRight: fadeRightClass,
  cellSpan: "block w-full",
  block: "block",
  bold: "font-bold",
  fadeIcon: "lucide lucide-chevron-right text-muted-foreground size-5",
  minCell: "min-w-10",
  rowHeader: "text-foreground relative",
  timeLabel: "bg-card absolute top-[-8px] left-0 w-full px-1 text-center"
} as const

const INDEX_TYPES = ["LEC", "LAB", "SEM", "TUT", "DES", "PRJ"] as const
const INDEX_STYLE_CLASSES = INDEX_TYPES.flatMap((type) => {
  const style = getIndexTypeStyle(type)
  return [style.borderLeft, style.text, style.textAlt, style.background]
})

/**
 * Every class token renderOfferingBodyHtml can emit. The offering shell puts
 * this on one dummy element so the in-render critical-CSS split keeps every
 * offering-page rule in the shared <style> block.
 */
export const OFFERING_CLASS_UNION = [
  ...Object.values(CLASSES),
  ...INDEX_STYLE_CLASSES
]
  .join(" ")
  .split(/\s+/)
  .filter((token, index, all) => token && all.indexOf(token) === index)
  .join(" ")

const TRIANGLE_ALERT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-triangle-alert" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path></svg>'

const ARROW_RIGHT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right size-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>'

const CHEVRON_RIGHT_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right size-4 shrink-0" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>'

const FADE_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right text-muted-foreground size-5" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>'

function renderIndexTable(indexes: Record<string, Index[]>): string {
  const hasIndexes = Object.values(indexes).length > 0
  if (!hasIndexes) {
    return `<div class="${escapeAttr(CLASSES.emptyIndexes)}"><p class="${escapeAttr(CLASSES.emptyIndexesText)}">No indexes available for this semester</p></div>`
  }

  const moduleKeyByIndexKey = new Map<string, string>()
  for (const [moduleKey, list] of Object.entries(indexes)) {
    for (const item of list) {
      if (!moduleKeyByIndexKey.has(item.key)) {
        moduleKeyByIndexKey.set(item.key, moduleKey)
      }
    }
  }

  const matrix = generateTimetableMatrix(
    Object.fromEntries(
      Object.entries(indexes).map(([moduleKey, list]) => [moduleKey, [...list]])
    ) as TimetableWithIndex,
    9
  )
  const TABLE_MATRIX = matrix.TABLE_MATRIX
  const TABLE_MAX_DAY_COLUMNS = matrix.TABLE_MAX_DAY_COLUMNS
  const TABLE_OVERFLOW_THRESHOLD = matrix.TABLE_OVERFLOW_THRESHOLD
  const dayLabels: Record<number, string> = TRUN_DAY_MAP

  let tableHead = `<tr><th class="${escapeAttr(CLASSES.timeslot)}"></th>`
  const dayCount = Object.keys(TABLE_MAX_DAY_COLUMNS).length
  for (let i = 0; i < dayCount; i++) {
    tableHead += `<th colspan="${TABLE_MAX_DAY_COLUMNS[i + 1]}">${escapeHtml(dayLabels[i + 1])}</th>`
  }
  tableHead += "</tr>"

  let tableBody = ""
  for (const [matrixKey, rowData] of Object.entries(TABLE_MATRIX)) {
    const tsIndex = parseInt(matrixKey)
    const rowHasContent = rowData.some((dayColumn) => dayColumn.length > 0)
    tableBody += rowHasContent
      ? `<tr style="height:${TABLE_SETTINGS.ROW_HEIGHT_PX}px">`
      : "<tr>"
    tableBody += `<th scope="row" class="text-foreground relative"><span class="bg-card absolute top-[-8px] left-0 w-full px-1 text-center">${escapeHtml(STARS_TIMESLOTS[tsIndex].start)}</span><div class="${escapeAttr(CLASSES.timeslot)}"></div></th>`

    for (let dayIndex = 0; dayIndex < rowData.length; dayIndex++) {
      const dayColumn = rowData[dayIndex]
      const rowDayIndex = dayIndex + 1
      const maxColSpan = TABLE_MAX_DAY_COLUMNS[rowDayIndex]
      const emptyArrayLength = maxColSpan - dayColumn.length

      for (const index of dayColumn) {
        const firstIndex = getFirstTsIndex(index)
        const isLecture = getIndexType(index.type) === "LEC"
        if (!(firstIndex === tsIndex && rowDayIndex === index.day)) {
          continue
        }

        const moduleKey = moduleKeyByIndexKey.get(index.key) ?? ""
        const moduleIndexes = indexes[moduleKey] ?? []
        const variations = moduleIndexes.filter(
          (i) =>
            i.key === index.key && i.day === index.day && i.time === index.time
        )
        const hasDiffRemarks = variations.some(
          (v) => v.remarks !== index.remarks && v.remarks !== ""
        )
        const hasDiffVenues = variations.some((v) => v.venue !== index.venue)
        const indexRemarks = hasDiffRemarks
          ? variations.map((x) => x.remarks).join(", ")
          : index.remarks
        const indexVenues = hasDiffVenues
          ? variations.map((x) => x.venue).join(", ")
          : index.venue

        const indexStyle = getIndexTypeStyle(index.type)
        const indexType = getIndexType(index.type)
        const moduleKeyText = isLecture ? "COMMON" : moduleKey
        const dayLabel = dayLabels[index.day]
        const cellClass = `${CELL_BASE} ${indexStyle.background}`
        const cellHeightPx = TABLE_SETTINGS.ROW_HEIGHT_PX * index.duration

        tableBody += `<td${attr("rowspan", index.duration)} style="height:${cellHeightPx}px" class="${escapeAttr(CLASSES.cellTd)}"><div class="${escapeAttr(cellClass)}" style="--cell-block-opacity:1"><span class="${escapeAttr(CLASSES.cellSpan)}" data-cell-fit="true"${attr("data-duration", index.duration)}><span class="${escapeAttr(CLASSES.block)}"><span class="${escapeAttr(`${CLASSES.bold} ${indexStyle.text}`)}">${escapeHtml(moduleKeyText)}</span><span class="${escapeAttr(indexStyle.textAlt)}"> ${escapeHtml(indexType)}</span> (${escapeHtml(index.group)})</span><span class="${escapeAttr(CLASSES.block)}">${escapeHtml(index.time)} ${escapeHtml(dayLabel)}</span><span class="${escapeAttr(CLASSES.block)}">${escapeHtml(indexVenues)}</span><span class="${escapeAttr(CLASSES.block)}">${escapeHtml(formatRemarks(indexRemarks))}</span><span class="${escapeAttr(CLASSES.block)}"></span></span></div></td>`
      }

      for (let i = 0; i < emptyArrayLength; i++) {
        tableBody += '<td class="min-w-10"></td>'
      }
    }
    tableBody += "</tr>"
  }

  const tableClass = `${CLASSES.tableBase} ${TABLE_OVERFLOW_THRESHOLD ? CLASSES.tableAuto : CLASSES.tableFixed}`
  const scrollWrapper = TABLE_OVERFLOW_THRESHOLD
    ? `<div class="${escapeAttr(CLASSES.overflow)}">`
    : "<div class>"

  return `<div class="${escapeAttr(CLASSES.relative)}">${scrollWrapper}<table class="${escapeAttr(tableClass)}"><thead>${tableHead}</thead><tbody>${tableBody}</tbody></table></div><div aria-hidden="true" style="background:linear-gradient(to right, hsl(var(--background)), transparent)" class="${escapeAttr(CLASSES.fadeLeft)}"></div><div aria-hidden="true" style="background:linear-gradient(to left, hsl(var(--background)) 15%, transparent)" class="${escapeAttr(CLASSES.fadeRight)}">${FADE_ICON_SVG}</div></div>`
}

export function renderOfferingBodyHtml(props: OfferingPageProps): string {
  const {
    code,
    year,
    semester,
    moduleData,
    indexes,
    exam,
    isCurrentOffering,
    canonicalToLatest
  } = props
  const categories = moduleData.categories ?? []
  const semName = termNameLong(semester)
  const semLabel = `${formatAcademicYear(year, "full")} ${semName}`
  const crumbs = [
    { name: "Mods", label: "Mods", href: "/mods" },
    { name: code, label: code, href: getModuleUrl(code) },
    {
      name: semLabel,
      label: semLabel,
      href: getModuleVersionUrl(code, year, semester)
    }
  ]

  let html = ""

  const structuredData = [
    breadcrumbListJsonLd(crumbs),
    canonicalToLatest
      ? null
      : courseInstanceJsonLd({
          code,
          year,
          semester,
          name: `${moduleData.title} (${semLabel})`
        })
  ].filter(Boolean)
  for (const item of structuredData) {
    if (item) {
      html += `<script type="application/ld+json">${serializeJsonLd(item)}</script>`
    }
  }

  if (!isCurrentOffering) {
    html += `<div data-slot="alert" role="note" class="${escapeAttr(alertWarningLargeClass)}">${TRIANGLE_ALERT_SVG}<div data-slot="alert-title" class="${escapeAttr(alertTitleClass)}">You are viewing an old semester: ${escapeHtml(semLabel)}</div><div data-slot="alert-description" class="${escapeAttr(alertDescriptionBlockClass)}">Class times, venues and exams may have changed since. <a data-slot="text-link" class="${escapeAttr(mutedArrowLinkClass)}" href="${escapeAttr(getModuleUrl(code))}">View current offering${ARROW_RIGHT_SVG}</a></div></div>`
  }

  html += `<div class="${escapeAttr(CLASSES.layout)}"><div class="${escapeAttr(CLASSES.mainColumn)}"><span class="${escapeAttr(CLASSES.breadcrumbs)}">`
  for (let idx = 0; idx < crumbs.length; idx++) {
    const { href, label } = crumbs[idx]
    const current = idx === crumbs.length - 1
    if (idx > 0) html += CHEVRON_RIGHT_SVG
    if (current) {
      html += `<span aria-current="page" class="${escapeAttr(CLASSES.crumbCurrent)}">${escapeHtml(label)}</span>`
    } else {
      html += `<a href="${escapeAttr(href)}" class="${escapeAttr(CLASSES.crumbLink)}">${escapeHtml(label)}</a>`
    }
  }
  html += `</span><div class="${escapeAttr(headerClass)}"><h1 class="${escapeAttr(CLASSES.title)}">${escapeHtml(formatTitle(moduleData.title))}</h1><p class="${escapeAttr(CLASSES.semester)}">${escapeHtml(semLabel)}</p></div>`
  if (moduleData.description) {
    html += `<p class="${escapeAttr(CLASSES.description)}">${escapeHtml(moduleData.description)}</p>`
  }
  html += `</div><div class="${escapeAttr(CLASSES.tableColumn)}"><table class="${escapeAttr(CLASSES.dataTable)}"><tbody>`
  html += `<tr><td>AUs</td><td>${escapeHtml(moduleData.au)} AUs</td></tr>`

  if (categories.length > 0) {
    html += `<tr><td>Categories</td><td><div class="${escapeAttr(CLASSES.categories)}">`
    for (const cat of categories) {
      html += `<span class="${escapeAttr(CLASSES.category)}">${escapeHtml(MODULE_CATEGORY[cat] ?? cat)}</span>`
    }
    html += "</div></td></tr>"
  }

  const optionalRows: Array<[string, string | undefined]> = [
    ["Grade Type", moduleData.gradeType],
    ["Not Available To Programme", moduleData.notAvailableToProgramme],
    [
      "Not Available To All Programme With",
      moduleData.notAvailableToAllProgrammeWith
    ],
    [
      "Not Available As BDE/UE To Programme",
      moduleData.notAvailableAsBdeueToProgramme
    ],
    [
      "Not Available As Core To Programme",
      moduleData.notAvailableAsCoreToProgramme
    ],
    ["Not Available As PE To Programme", moduleData.notAvailableAsPeToProgramme]
  ]
  for (const [label, value] of optionalRows) {
    if (value) {
      html += `<tr><td>${label}</td><td>${escapeHtml(value)}</td></tr>`
    }
  }

  if (moduleData.mutuallyExclusiveWith) {
    html += `<tr><td>Mutually Exclusive With</td><td>${escapeHtml(moduleData.mutuallyExclusiveWith.join(", "))}</td></tr>`
  }

  if (moduleData.extras) {
    for (const [label, value] of Object.entries(moduleData.extras)) {
      html += `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`
    }
  }

  html += `<tr><td>Exam</td><td>${exam ? escapeHtml(`${exam.date}, ${exam.start_time} - ${exam.end_time}`) : ""}</td></tr>`
  html += `</tbody></table></div></div>`

  html += `<div class="${escapeAttr(CLASSES.indexSection)}"><h2 class="${escapeAttr(sectionHeadingClass)}">Available indexes</h2>`
  if (!isCurrentOffering) {
    html += `<div data-slot="alert" role="note" class="${escapeAttr(alertWarningClass)}">${TRIANGLE_ALERT_SVG}<div data-slot="alert-description" class="${escapeAttr(alertDescriptionBlockOnlyClass)}">These class times are for ${escapeHtml(semLabel)} only. <a data-slot="text-link" class="${escapeAttr(mutedArrowLinkClass)}" href="${escapeAttr(getModuleUrl(code))}">See the current timings${ARROW_RIGHT_SVG}</a></div></div>`
  }
  html += renderIndexTable(indexes)
  html += "</div>"

  return html
}

import type { AllModule, ModsGroupBy } from "@/types/mods"
import { MODULE_LABELS, isBde } from "@/lib/module-labels"
import { MODULE_CATEGORY, MODULE_FACULTY } from "@/lib/module-constants"
import type { SeasonIndexes } from "@/hooks/use-season-indexes"

export const CODE_QUERY_RE = /^[a-z]{2,4}\d*/i

export const TYPE_PRIORITY: ModuleType[] = [
  "CNY",
  "USP",
  "GERP",
  "MLOAD",
  "GLOAD",
  "CORE"
]

export function getGroupKey(module: AllModule, groupBy: ModsGroupBy): string {
  switch (groupBy) {
    case "level":
      return module.code.slice(2, 3)
    case "au":
      return module.au ?? "?"
    case "faculty":
      return module.faculty || "OTHER"
    case "type": {
      const cats = module.categories ?? []
      if (cats.length === 0) return "OTHER"
      return TYPE_PRIORITY.find((p) => cats.includes(p)) ?? cats[0]
    }
    default:
      return ""
  }
}

export function getGroupLabel(key: string, groupBy: ModsGroupBy): string {
  switch (groupBy) {
    case "level":
      return `Level ${key}`
    case "au":
      return `${key} AU`
    case "faculty":
      return `${MODULE_FACULTY[key as ModuleFaculty] ?? key} (${key})`
    case "type":
      return MODULE_CATEGORY[key as ModuleType] ?? key
    default:
      return key
  }
}

export function groupModules(modules: AllModule[], groupBy: ModsGroupBy) {
  const map = new Map<string, AllModule[]>()
  for (const m of modules) {
    const key = getGroupKey(m, groupBy)
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(m)
  }
  const entries = Array.from(map.entries()).map(([key, mods]) => ({
    key,
    label: getGroupLabel(key, groupBy),
    modules: mods
  }))
  if (groupBy === "level" || groupBy === "au") {
    entries.sort((a, b) =>
      a.key.localeCompare(b.key, "en-US", { numeric: true })
    )
  } else {
    entries.sort((a, b) => a.label.localeCompare(b.label, "en-US"))
  }
  return entries
}

/**
 * Parses a multi-value filter param ("2,3", or "all"/empty for no filter). A
 * single value like "2" still parses, so older links keep working.
 */
export function parseFilterList(value: string | undefined): string[] {
  if (!value || value === "all") return []
  return value.split(",").filter(Boolean)
}

interface LowerTitle {
  title: string
  lower: string
}

const lowerTitleCache = new WeakMap<AllModule, LowerTitle>()

/**
 * Lowercased title, cached per module object so repeat filter passes (one per
 * facet option) skip the work. The original title is checked too, so a module
 * whose title changes still gets a fresh value.
 */
function lowerTitle(module: AllModule): string {
  const cached = lowerTitleCache.get(module)
  if (cached && cached.title === module.title) return cached.lower
  const lower = module.title.toLowerCase()
  lowerTitleCache.set(module, { title: module.title, lower })
  return lower
}

export function filterModules(
  modules: AllModule[],
  opts: {
    searchTerm: string
    moduleType: string
    moduleFaculty: string
    moduleLevel: string
    /** Comma list of MODULE_LABELS ids; every one listed must match. */
    moduleLabels?: string
    currentOnly: boolean
    favouritesOnly?: boolean
    favouriteModules?: string[]
    allowedDays?: number[]
    timeStart?: number
    timeEnd?: number
    indexes?: SeasonIndexes
  }
): AllModule[] {
  let filtered = modules

  if (opts.currentOnly) {
    filtered = filtered.filter((m) => m.isCurrentSemester)
  }

  if (opts.favouritesOnly && opts.favouriteModules) {
    filtered = filtered.filter((m) => opts.favouriteModules!.includes(m.code))
  }

  const types = parseFilterList(opts.moduleType)
  if (types.length > 0) {
    filtered = filtered.filter((m) =>
      types.some((t) =>
        // GLOAD means BDE, which is isBde's call, not a raw category check.
        t === "GLOAD"
          ? isBde(m)
          : (m.categories ?? []).includes(t as ModuleType)
      )
    )
  }

  const labelIds = parseFilterList(opts.moduleLabels)
  if (labelIds.length > 0) {
    const tests = MODULE_LABELS.filter((l) => labelIds.includes(l.id)).map(
      (l) => l.test
    )
    filtered = filtered.filter((m) => tests.every((test) => test(m)))
  }

  const faculties = parseFilterList(opts.moduleFaculty)
  if (faculties.length > 0) {
    filtered = filtered.filter((m) => faculties.includes(m.faculty ?? ""))
  }

  const levels = parseFilterList(opts.moduleLevel)
  if (levels.length > 0) {
    filtered = filtered.filter((m) => levels.includes(m.code.slice(2, 3)))
  }

  if (opts.allowedDays && opts.allowedDays.length > 0 && opts.indexes) {
    filtered = filtered.filter((m) => {
      const mi = opts.indexes![m.code]
      if (!mi) return true
      return Object.values(mi).some((slots) =>
        slots.every((s) => opts.allowedDays!.includes(s.day))
      )
    })
  }

  if (
    (opts.timeStart !== undefined || opts.timeEnd !== undefined) &&
    opts.indexes
  ) {
    filtered = filtered.filter((m) => {
      const mi = opts.indexes![m.code]
      if (!mi) return true
      return Object.values(mi).some((slots) =>
        slots.every((s) => {
          const [startStr, endStr] = s.time.split("-")
          const st = parseInt(startStr)
          const en = parseInt(endStr)
          return (
            (opts.timeStart === undefined || st >= opts.timeStart) &&
            (opts.timeEnd === undefined || en <= opts.timeEnd)
          )
        })
      )
    })
  }

  if (opts.searchTerm) {
    const q = opts.searchTerm.toLowerCase()
    if (CODE_QUERY_RE.test(q)) {
      const codeMatches = filtered.filter((m) =>
        m.code.toLowerCase().includes(q)
      )
      const titleMatches = filtered.filter(
        (m) => !m.code.toLowerCase().includes(q) && lowerTitle(m).includes(q)
      )
      filtered = [...codeMatches, ...titleMatches]
    } else {
      filtered = filtered.filter(
        (m) => lowerTitle(m).includes(q) || m.code.toLowerCase().includes(q)
      )
    }
  }

  return filtered
}

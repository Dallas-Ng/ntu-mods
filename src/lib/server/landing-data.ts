/**
 * Build-time data for the BDE and topic landing pages.
 *
 * Reads the generated static files in public/data/api, so it uses node:fs and
 * must never be imported by an on-demand route. Every landing page is
 * prerendered, and the build fails with a clear message when `pnpm data` has
 * not been run.
 *
 * The selectors are pure and exported separately: the config tests and the
 * build both call the same function, so a page cannot list a different set of
 * modules from the one its count promised.
 */

import { readFile } from "node:fs/promises"
import path from "node:path"

import type { AllModule } from "@/types/mods"
import type { LandingPage, LandingSelector } from "@/config/landing-pages"
import { getChildPages } from "@/config/landing-pages"
import { isBde, MODULE_LABELS } from "@/lib/module-labels"
import { getTopic, matchesTopic, MODULE_TOPICS } from "@/lib/module-topics"

export type SearchEntries = Record<string, [title: string, description: string]>

interface SearchFile {
  semester: string
  modules: SearchEntries
}

interface StatusFile {
  year: string
  semester: string
}

export interface LandingModules {
  modules: AllModule[]
  count: number
  year: string
  semester: string
}

export interface LandingChild {
  page: LandingPage
  count: number
}

const DATA_DIR = path.join(process.cwd(), "public/data/api")

const ALL_TOPICS = MODULE_TOPICS.filter((topic) => topic.scope === "all")

async function readJson<T>(file: string): Promise<T> {
  const full = path.join(DATA_DIR, file)
  try {
    return JSON.parse(await readFile(full, "utf-8")) as T
  } catch {
    throw new Error(
      `Landing pages need ${path.relative(process.cwd(), full)}, which is missing or unreadable. Run pnpm data before building the site.`
    )
  }
}

/**
 * Applies a page's selector to the module list. Pure, so tests can run it
 * against a fixture or the real data without touching the filesystem.
 *
 * Every page is current-semester only. BDE selectors start from `isBde`; topic
 * selectors use the reviewed title and description rules and keep every
 * category. Manual include and exclude lists live inside `matchesTopic`.
 */
export function selectLandingModules(
  selector: LandingSelector,
  modules: AllModule[],
  search: SearchEntries
): AllModule[] {
  const current = modules.filter((m) => m.isCurrentSemester)

  const selected = current.filter((m) => {
    if (selector.kind === "bde") return isBde(m)

    if (selector.kind === "bde-label") {
      const label = MODULE_LABELS.find((l) => l.id === selector.label)
      return isBde(m) && label !== undefined && label.test(m)
    }

    const [title, description] = search[m.code] ?? [m.title, ""]

    // The hub lists every module in a topic that spans all categories.
    if (selector.kind === "topics") {
      return ALL_TOPICS.some((topic) =>
        matchesTopic(topic, m.code, title, description)
      )
    }

    const topic = getTopic(selector.topic)
    if (!topic) return false

    if (selector.kind === "bde-topic" && !isBde(m)) return false

    return matchesTopic(topic, m.code, title, description)
  })

  return selected.sort((a, b) => a.code.localeCompare(b.code))
}

let staticData: Promise<{
  modules: AllModule[]
  search: SearchEntries
  year: string
  semester: string
}> | null = null

/** Reads and caches the three files the landing pages share. */
function loadStaticData() {
  if (!staticData) {
    staticData = (async () => {
      const [status, moduleFile] = await Promise.all([
        readJson<StatusFile>("status.json"),
        readJson<{ modules: AllModule[] }>("modules.json")
      ])
      const search = await readJson<SearchFile>(
        `search/${status.year}_${status.semester}.json`
      )
      return {
        modules: moduleFile.modules,
        search: search.modules,
        year: status.year,
        semester: status.semester
      }
    })()
  }
  return staticData
}

/** The modules a page lists, sorted by code, with the count it shows. */
export async function getLandingModules(
  page: LandingPage
): Promise<LandingModules> {
  const { modules, search, year, semester } = await loadStaticData()
  const selected = selectLandingModules(page.selector, modules, search)
  return { modules: selected, count: selected.length, year, semester }
}

/** Counts for the cards a parent page shows, without carrying the lists. */
export async function getLandingChildren(
  parentPath: string
): Promise<LandingChild[]> {
  return Promise.all(
    getChildPages(parentPath).map(async (page) => ({
      page,
      count: (await getLandingModules(page)).count
    }))
  )
}

/**
 * Build-time module-path check shared by the Markdown plugin and any component
 * that links to modules (such as ChangelogLink).
 *
 * A module path is "known" when it is one of the paths the e2e module-link
 * check accepts: `/mods/<code>` and `/mods/<code>/<year>/<semester>` for every
 * latest offering, plus every versioned offering. Any href that is not a module
 * path counts as known, so callers only ever reject links to missing modules.
 */
import {
  latestOfferings,
  versionedOfferings
} from "@/lib/server/db/json-source"

const SITE = process.env.SITE_URL || "https://ntumods.com"
const ORIGIN = new URL(SITE).origin
const MODULE_PATH = /^\/mods\/[A-Z0-9]+(\/\d{4}\/[12ST])?$/

let knownPathsCache: Set<string> | null = null

function knownPaths(): Set<string> {
  if (knownPathsCache) return knownPathsCache
  const known = new Set<string>()
  for (const o of latestOfferings()) {
    known.add(`/mods/${o.code}`)
    known.add(`/mods/${o.code}/${o.year}/${o.semester}`)
  }
  for (const o of versionedOfferings(0))
    known.add(`/mods/${o.code}/${o.year}/${o.semester}`)
  knownPathsCache = known
  return known
}

/** Internal pathname like e2e/links.spec.ts `internal()`, or null if external. */
function internalPath(href: string): string | null {
  if (/^(mailto:|tel:|javascript:)/.test(href)) return null
  let url: URL
  try {
    url = new URL(href, `${SITE}/`)
  } catch {
    return null
  }
  if (url.origin !== ORIGIN) return null
  let path =
    url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname
  if (path.endsWith(".html")) path = path.slice(0, -".html".length)
  return path
}

export function isKnownModulePath(href: string): boolean {
  const path = internalPath(href)
  if (!path || !MODULE_PATH.test(path)) return true
  return knownPaths().has(path)
}

// Which module URLs the sitemaps advertise, and with what date. The XML sitemap
// (scripts/build-sitemap.mts) lists every /mods/CODE page and recent /Y/S pages;
// the /sitemap page lists recent modules only. Pages left out still resolve and
// stay indexable.

import { singaporeDateParts } from "@/lib/singapore-time"

/**
 * First calendar year of the academic year containing `now` (AY starts in
 * August).
 */
export const currentAYStart = (now = new Date()) => {
  const { year, month } = singaporeDateParts(now)
  return month >= 8 ? year : year - 1
}

/** Versioned /mods/CODE/Y/S pages: this and the previous AY. */
export const versionedYearCutoff = (now = new Date()) => currentAYStart(now) - 1

/**
 * /mods/CODE links on the /sitemap page: modules last offered in the last three
 * AYs, to keep that page light. The XML sitemap lists every module.
 */
export const moduleYearCutoff = (now = new Date()) => currentAYStart(now) - 2

/**
 * From July 2026 until this date, pages of modules outside the active semester
 * were sent with a 404 status although they rendered. Google still holds many
 * of those 404s, and a later `lastmod` is what tells it to fetch the page
 * again.
 */
const PAST_MODULE_PAGES_FIXED = "2026-10-12"
/** Modules last offered from this AY on still had data changes after the fix. */
const FIRST_AY_AFTER_FIX = 2026

/**
 * `lastmod` for /mods/CODE: when the module's data last changed, if known, and
 * for modules that were caught by the 404s, never earlier than the fix.
 */
export const moduleLastmod = (
  lastOfferedYear: string | number,
  dataDate?: string
): string | undefined => {
  if (Number(lastOfferedYear) >= FIRST_AY_AFTER_FIX) return dataDate
  return dataDate && Date.parse(dataDate) > Date.parse(PAST_MODULE_PAGES_FIXED)
    ? dataDate
    : PAST_MODULE_PAGES_FIXED
}

/**
 * What makes an older snapshot "the same page" as the module's latest offering:
 * the descriptive text. Index codes are renumbered every semester and programme
 * lists drift, but the page is still a near-duplicate, and Google folds it into
 * /mods/CODE anyway. Shared by the page's canonical tag and the sitemap so the
 * two cannot disagree.
 *
 * Text is compared by letters and digits only: the portal re-cases titles
 * between semesters ("To" vs "to") and mangles punctuation in descriptions
 * ("organization?s"), and Google still treats those pages as duplicates.
 */
const squash = (s?: string) => s?.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")

export const snapshotFingerprint = (m: {
  title: string
  description?: string
  au?: string | number
  gradeType?: string
}) =>
  JSON.stringify([squash(m.title), squash(m.description), m.au, m.gradeType])

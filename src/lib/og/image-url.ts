import { siteConfig } from "@/config/site"
import COHORTS from "@/data/api/programme-au/cohorts.json"
import dataUpdates from "@/data/data-updates.json"
import type { ModuleCardInput } from "@/lib/og/cards"
import {
  formatSemesterSlash,
  latestSemester,
  latestYear
} from "@/lib/semesters"
import type { DbExam, DbModule } from "@/lib/server/db/types"
import { hashCode } from "@/lib/vacancy/schedule"

/** Raise this when the module card's design changes, so apps fetch it again. */
const MODULE_CARD_DESIGN = 1
/** The same for the page cards: their design, or text written in the code. */
const PAGE_CARD_DESIGN = 1

export type ModuleCardData = Omit<ModuleCardInput, "logo">

/** What a module's card shows, from its newest offering. */
export const moduleCardData = (offering: {
  moduleData: DbModule
  year: string
  semester: string
  isCurrentOffering: boolean
  exam: DbExam | null
  indexes: Record<string, Index[]>
}): ModuleCardData => ({
  code: offering.moduleData.code,
  title: offering.moduleData.title,
  au: offering.moduleData.au,
  // One line of text, and never more than the emptiest card has room for.
  description: (offering.moduleData.description ?? "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .slice(0, 700),
  prerequisites: (offering.moduleData.prerequisite ?? []).flat(),
  lastOffered: offering.isCurrentOffering
    ? null
    : formatSemesterSlash(offering.year, offering.semester),
  exam: offering.exam,
  indexes: offering.indexes
})

/** One semester's card: that semester's classes and exam, even an old one's. */
export const offeringCardData = (
  offering: Omit<Parameters<typeof moduleCardData>[0], "isCurrentOffering">
): ModuleCardData => ({
  ...moduleCardData({ ...offering, isCurrentOffering: true }),
  semester: formatSemesterSlash(offering.year, offering.semester)
})

const cardVersion = (data: ModuleCardData) =>
  hashCode(JSON.stringify([MODULE_CARD_DESIGN, data])).toString(36)

/**
 * The module's card, drawn by src/astro/pages/og/mods/[code].png.ts. Chat apps
 * keep an image for as long as its URL stays the same, so `v` changes with what
 * the card shows.
 */
export function moduleImageUrl(data: ModuleCardData) {
  return `${siteConfig.url}/og/mods/${data.code}.png?v=${cardVersion(data)}`
}

/** The same for one semester: src/astro/pages/og/mods/[code]/[year]/. */
export function offeringImageUrl(
  offering: Parameters<typeof offeringCardData>[0]
) {
  const { year, semester } = offering
  const data = offeringCardData(offering)
  return `${siteConfig.url}/og/mods/${data.code}/${year}/${semester}.png?v=${cardVersion(data)}`
}

export const moduleImageAlt = ({ code, title }: DbModule) =>
  `${code} ${title} on NTUMods`

const pageVersion = [
  latestYear,
  latestSemester,
  dataUpdates[0]?.date,
  // Programme AU is published by hand, without a data update entry.
  COHORTS.map((cohort) => cohort.updatedOn)
    .sort()
    .at(-1),
  PAGE_CARD_DESIGN
].join("-")

/** "/topics/film" -> "topics-film", the file name `pnpm og` writes. */
export const pageCardName = (path: string) => path.slice(1).replaceAll("/", "-")

/**
 * The card of a page listed in scripts/og/generate.mts, drawn on every build.
 * `v` changes with each data update and each new programme AU document, so chat
 * apps fetch the new numbers.
 */
export const pageImageUrl = (path: string) =>
  `${siteConfig.url}/og/${pageCardName(path)}.png?v=${pageVersion}`

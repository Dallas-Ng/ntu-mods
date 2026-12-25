/**
 * Which landing page, if any, covers the filters set on /mods. Kept apart from
 * `config/landing-pages.ts` so the /mods island does not bundle every page's
 * intro and FAQs; a test checks each path here exists there.
 */

import {
  matchesTopic,
  MODULE_TOPICS,
  type ModuleTopic
} from "@/lib/module-topics"

export interface LandingMatch {
  path: string
  /** Link text, e.g. "Language BDEs". */
  name: string
  summary: string
}

/** The card copy for a topic, which may differ from its page copy. */
function cardFor(topic: ModuleTopic): [string, LandingMatch] {
  return [
    topic.slug,
    {
      path:
        topic.scope === "bde" ? `/bde/${topic.slug}` : `/topics/${topic.slug}`,
      name: topic.cardName ?? topic.name,
      summary: topic.cardSummary ?? topic.description
    }
  ]
}

/** Every topic's search card, keyed by slug. */
const TOPIC_PAGES: Record<string, LandingMatch> = Object.fromEntries(
  MODULE_TOPICS.map(cardFor)
)

/** The /topics pages a module belongs to, for links from its own page. */
export function topicPagesForModule(
  code: string,
  title: string,
  description: string
): LandingMatch[] {
  return MODULE_TOPICS.filter(
    (topic) =>
      topic.scope === "all" && matchesTopic(topic, code, title, description)
  ).map((topic) => TOPIC_PAGES[topic.slug])
}

/**
 * Topic words a person types as a whole query: each topic's aliases plus its
 * slug. The whole query has to match: "ai finance" stays a keyword search, not
 * the AI page.
 */
const TOPIC_ALIASES: Record<string, string> = Object.fromEntries(
  MODULE_TOPICS.flatMap((topic) =>
    [topic.slug, ...topic.aliases].map((alias) => [alias, topic.slug])
  )
)

/** Lower case, collapse whitespace, drop punctuation around the query. */
function normaliseQuery(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
}

/**
 * Drop a level suffix or the word "language": "japanese 1", "japanese level 2",
 * "korean language level 3", "chinese languages" all end up as the language.
 */
function stripLanguageSuffix(query: string): string {
  return query.replace(/\s+(?:level\s+)?\d+$/, "").replace(/\s+languages?$/, "")
}

/**
 * The topic a typed query names. A language accepts a level or "language"
 * suffix; everything else has to match the whole query, so "chinese history"
 * and "korean drama" stay keyword searches.
 */
function topicForSearchText(text: string): string | undefined {
  const query = normaliseQuery(text)
  if (TOPIC_ALIASES[query]) return TOPIC_ALIASES[query]
  const head = stripLanguageSuffix(query)
  if (head !== query && TOPIC_ALIASES[head] === "languages") return "languages"
  return undefined
}

const NO_EXAM_BDE: LandingMatch = {
  path: "/bde/no-exam",
  name: "BDEs with no exam",
  summary: "BDEs not in the official exam timetable, with what that means."
}

const ALL_BDE: LandingMatch = {
  path: "/bde",
  name: "All BDEs",
  summary: "Every BDE this semester, with popular starting points."
}

export const LANDING_MATCH_PATHS = [
  ...Object.values(TOPIC_PAGES),
  NO_EXAM_BDE,
  ALL_BDE
].map((page) => page.path)

/**
 * The most specific page for the filters: a topic page first, then BDEs with no
 * exam, then all BDEs. Only the BDE type counts: adding another type, such as
 * core, makes a wider list than any page.
 */
export function matchLandingPage({
  moduleTypes,
  labels,
  topic,
  searchText
}: {
  moduleTypes: string[]
  labels: string[]
  topic?: string
  /** Free text left over after the parser took the filter words out. */
  searchText?: string
}): LandingMatch | undefined {
  if (topic && TOPIC_PAGES[topic]) return TOPIC_PAGES[topic]
  const alias = searchText ? topicForSearchText(searchText) : undefined
  if (alias && TOPIC_PAGES[alias]) return TOPIC_PAGES[alias]
  const bdeOnly = moduleTypes.length === 1 && moduleTypes[0] === "GLOAD"
  if (!bdeOnly) return undefined
  if (labels.includes("noExam")) return NO_EXAM_BDE
  return ALL_BDE
}

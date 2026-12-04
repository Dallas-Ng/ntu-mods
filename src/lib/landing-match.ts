/**
 * Which landing page, if any, covers the filters set on /mods. Kept apart from
 * `config/landing-pages.ts` so the /mods island does not bundle every page's
 * intro and FAQs; a test checks each path here exists there.
 */

export interface LandingMatch {
  path: string
  /** Link text, e.g. "Language BDEs". */
  name: string
  summary: string
}

const TOPIC_PAGES: Record<string, LandingMatch> = {
  languages: {
    path: "/bde/languages",
    name: "Language BDEs",
    summary: "Every language BDE this semester, with prerequisites explained."
  },
  sports: {
    path: "/bde/sports",
    name: "Sports BDEs",
    summary: "Every sports BDE this semester, with what to expect."
  },
  ai: {
    path: "/topics/ai",
    name: "AI modules",
    summary: "AI, machine learning and generative AI across every school."
  },
  sustainability: {
    path: "/topics/sustainability",
    name: "Sustainability modules",
    summary: "Climate, clean energy and the circular economy."
  },
  film: {
    path: "/topics/film",
    name: "Film modules",
    summary: "Film production, cinema studies and screenwriting."
  }
}

/**
 * Languages with a BDE on the language page, in lower case, plus the variants
 * people type. "english" is deliberately absent: no English module is on that
 * page, so the card would link somewhere without what was searched for.
 */
const LANGUAGE_WORDS = [
  "arabic",
  "bahasa",
  "bahasa indonesia",
  "business chinese",
  "business korean",
  "chinese",
  "french",
  "german",
  "hindi",
  "indonesian",
  "italian",
  "japanese",
  "korean",
  "malay",
  "mandarin",
  "portuguese",
  "sgsl",
  "sign language",
  "singapore sign language",
  "spanish",
  "tamil",
  "thai",
  "vietnamese",
  // Country names, which students type instead of the language.
  "china",
  "france",
  "germany",
  "india",
  "indonesia",
  "italy",
  "japan",
  "korea",
  "malaysia",
  "portugal",
  "spain",
  "thailand",
  "vietnam"
]

/** Sports with a BDE on the sports page, plus the words people use for them. */
const SPORT_WORDS = [
  "badminton",
  "basketball",
  "biomechanics",
  "coaching",
  "dance",
  "dancing",
  "fitness",
  "floorball",
  "football",
  "gym",
  "hip hop",
  "hip-hop",
  "hockey",
  "netball",
  "pe",
  "physical education",
  "pilates",
  "ping pong",
  "rugby",
  "soccer",
  "squash",
  "table tennis",
  "tchoukball",
  "tennis",
  "volleyball",
  "yoga"
]

function wordsToTopic(words: string[], topic: string): Record<string, string> {
  return Object.fromEntries(words.map((word) => [word, topic]))
}

/**
 * Topic words a person types as a whole query. The parser only turns languages
 * and sports into a topic filter, so these cover the rest. The whole query has
 * to match: "ai finance" stays a keyword search, not the AI page.
 */
const TOPIC_ALIASES: Record<string, string> = {
  ai: "ai",
  "a.i": "ai",
  "a.i.": "ai",
  "artificial intelligence": "ai",
  "machine learning": "ai",
  ml: "ai",
  "generative ai": "ai",
  genai: "ai",
  sustainability: "sustainability",
  sustainable: "sustainability",
  climate: "sustainability",
  "climate change": "sustainability",
  "renewable energy": "sustainability",
  film: "film",
  films: "film",
  cinema: "film",
  filmmaking: "film",
  movies: "film",
  language: "languages",
  languages: "languages",
  sport: "sports",
  sports: "sports",
  ...wordsToTopic(LANGUAGE_WORDS, "languages"),
  ...wordsToTopic(SPORT_WORDS, "sports")
}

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
  if (head !== query && LANGUAGE_WORDS.includes(head)) return "languages"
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

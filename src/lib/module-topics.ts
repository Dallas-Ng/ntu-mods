/**
 * Curated topics for landing pages and topic search.
 *
 * Each topic is a small, reviewable rule over a module's code, title and
 * description, plus manual include and exclude lists for the cases a keyword
 * rule gets wrong. `scope` says where the topic belongs: "bde" topics are
 * subsets of the BDE list, "all" topics span every module.
 */

export type TopicScope = "bde" | "all"

export interface ModuleTopic {
  slug: string
  name: string
  scope: TopicScope
  description: string
  /** Module codes forced into the topic even if the rule does not match. */
  include?: string[]
  /** Module codes forced out of the topic even if the rule matches. */
  exclude?: string[]
  matches: (code: string, title: string, description: string) => boolean
}

const LANGUAGE_CODE_RE = /^L[A-Z]\d{4}$/
const SPORTS_CODE_RE = /^SS5\d{3}$/

// Case-sensitive so lower-case "ai" inside a word cannot match. Phrases are
// case-insensitive because titles and descriptions are sentence case.
const AI_UPPER_RE = /\bAI\b|\bA\.I\./
const AI_PHRASE_RE =
  /artificial intelligence|\bmachine learning|\bdeep learning|\bneural networks?|\bgenerative (?:ai|artificial|models?)\b|\blarge language models?/i
const AI_GLOBAL_RES = [
  new RegExp(AI_UPPER_RE.source, "g"),
  new RegExp(AI_PHRASE_RE.source, "gi")
]

/** How often a text names AI, so a passing mention can be told apart. */
function aiMentions(value: string): number {
  return AI_GLOBAL_RES.reduce(
    (total, re) => total + (value.match(re)?.length ?? 0),
    0
  )
}

// "Carbon steel", "carbon fibre" and "carbon nanotubes" are materials, not
// climate. Remove those phrases before looking for the sustainability stem.
const SUSTAINABILITY_NEGATIVE_RE =
  /\bcarbon (?:steel|fib(?:er|re)s?|nanotubes?)\b/gi
const SUSTAINABILITY_RE =
  /\bsustainab|climate|\bcarbon\b|\brenewable|\bcircular economy/i

// "screen" matches the word only, so "screening" (biology) and "silkscreen"
// (printing) are left out. "films" in engineering is handled by the negative
// phrases below.
const FILM_RE =
  /\b(filmmaking|filmmaker|films?|cinematography|cinematic|cinemas?|screenplays?|screenwriting|screen|documentar(?:y|ies)|moving image|motion pictures?)\b/i
const FILM_GLOBAL_RE = new RegExp(FILM_RE.source, "gi")
const FILM_NEGATIVE_RE =
  /\bthin[- ]films?\b|\bfilm (?:deposition|growth|condensation|photography)\b|\bpolymer films?\b|\bsolar films?\b|\bfilm and dropwise\b/i

function text(title: string, description: string): string {
  return `${title} ${description}`
}

export const MODULE_TOPICS: ModuleTopic[] = [
  {
    slug: "languages",
    name: "Languages",
    scope: "bde",
    description:
      "Language modules offered as BDEs, from Arabic and Chinese to Japanese and Spanish.",
    matches: (code) => LANGUAGE_CODE_RE.test(code)
  },
  {
    slug: "sports",
    name: "Sports",
    scope: "bde",
    description:
      "Sports and physical activity modules offered as BDEs, from badminton to yoga.",
    matches: (code) => SPORTS_CODE_RE.test(code)
  },
  {
    slug: "ai",
    name: "Artificial intelligence",
    scope: "all",
    description:
      "Modules that teach or apply artificial intelligence, machine learning and related methods.",
    // A title that names AI is enough. A description needs three mentions,
    // so "uses AI tools" in a fluid mechanics or careers course does not count.
    // Reviewed: the excluded modules use AI as a tool or name it as one
    // application among many.
    include: ["EE4228", "SC4003"],
    exclude: ["AB1601", "BS3022", "MA1602", "MH4520"],
    matches: (_code, title, description) =>
      AI_UPPER_RE.test(title) ||
      AI_PHRASE_RE.test(title) ||
      aiMentions(description) >= 3
  },
  {
    slug: "sustainability",
    name: "Sustainability",
    scope: "all",
    description:
      "Modules about sustainability, climate, clean energy and the circular economy.",
    matches: (_code, title, description) => {
      const value = text(title, description).replace(
        SUSTAINABILITY_NEGATIVE_RE,
        " "
      )
      return SUSTAINABILITY_RE.test(value)
    }
  },
  {
    slug: "film",
    name: "Film and cinema",
    scope: "all",
    description:
      "Modules about film, cinema, documentary and the moving image.",
    matches: (code, title, description) => {
      // Language modules mention films as cultural material, not as a subject.
      if (LANGUAGE_CODE_RE.test(code)) return false

      const value = text(title, description)
      if (FILM_NEGATIVE_RE.test(value)) return false
      if (FILM_RE.test(title)) return true

      // A single passing mention in a long description is not a film module.
      return (description.match(FILM_GLOBAL_RE)?.length ?? 0) >= 2
    }
  }
]

export function getTopic(slug: string): ModuleTopic | undefined {
  return MODULE_TOPICS.find((topic) => topic.slug === slug)
}

/**
 * Applies a topic's manual include and exclude lists around its keyword rule.
 * Exclude wins when a code appears in both.
 */
export function matchesTopic(
  topic: ModuleTopic,
  code: string,
  title: string,
  description: string
): boolean {
  if (topic.exclude?.includes(code)) return false
  if (topic.include?.includes(code)) return true
  return topic.matches(code, title, description)
}

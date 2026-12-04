/**
 * Module search over codes, titles and (optionally) descriptions.
 *
 * Pure and framework-free so `/mods`, the MCP server and the landing pages can
 * share one ranking. Descriptions come from the lazy search file built by
 * `scripts/build-search-index.mts`; without it only codes and titles are
 * searched, which is what the in-memory MCP list has.
 */

import type { AllModule } from "@/types/mods"

export type SearchableModule = Pick<AllModule, "code" | "title" | "categories">

export type SearchMatch = "code" | "title" | "description"

/** A query that starts with a code prefix, e.g. "cz20" or "ab1234". */
export const CODE_QUERY_RE = /^[a-z]{2,4}\d/i

/**
 * Hand-kept aliases seeded from the search log. Keys are lower case; values are
 * matched the same way as the typed term (word starts, so "film" also matches
 * "films"). Expansion is symmetric except where a short form has no useful long
 * form to search for.
 */
export const SYNONYMS: Record<string, string[]> = {
  ai: ["artificial intelligence"],
  "artificial intelligence": ["ai"],
  ml: ["machine learning"],
  "machine learning": ["ml"],
  psych: ["psychology"],
  psychology: ["psych"],
  film: ["cinema"],
  cinema: ["film"],
  maths: ["mathematics", "math"],
  math: ["mathematics", "maths"],
  mathematics: ["maths", "math"],
  stats: ["statistics"],
  statistics: ["stats"],
  econ: ["economics"],
  economics: ["econ"],
  comms: ["communication"],
  communication: ["comms"]
}

const RANK = {
  exactCode: 0,
  codePrefix: 1,
  codeContains: 2,
  title: 3,
  description: 4
} as const

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Matches a word or phrase at a word start. A trailing `\b` is deliberately
 * absent so "film" finds "films"; the leading `\b` is what stops "ai" finding
 * "painting".
 */
function wordStartRegExp(phrase: string): RegExp {
  const words = phrase.split(/\s+/).filter(Boolean).map(escapeRegExp)
  return new RegExp(`\\b${words.join("\\W+")}`, "i")
}

/**
 * An abbreviation with a synonym ("ai", "ml") must match a whole word, so "ai"
 * does not find "Aided" or "Aircraft". Other terms match word starts.
 */
function termRegExp(phrase: string): RegExp {
  if (phrase.length <= 3 && SYNONYMS[phrase]) {
    return new RegExp(`\\b${escapeRegExp(phrase)}\\b`, "i")
  }
  return wordStartRegExp(phrase)
}

interface QueryTerm {
  alternatives: RegExp[]
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean)
}

/**
 * Splits a query into terms, merging multi-word synonym keys ("artificial
 * intelligence") into one term so either the phrase or its alias can match.
 */
function queryTerms(query: string): QueryTerm[] {
  const tokens = tokenize(query)
  const terms: QueryTerm[] = []
  let i = 0
  while (i < tokens.length) {
    let merged = false
    for (const size of [3, 2]) {
      if (i + size > tokens.length) continue
      const phrase = tokens.slice(i, i + size).join(" ")
      const synonyms = SYNONYMS[phrase]
      if (synonyms) {
        terms.push({
          alternatives: [phrase, ...synonyms].map(termRegExp)
        })
        i += size
        merged = true
        break
      }
    }
    if (merged) continue
    const token = tokens[i]
    terms.push({
      alternatives: [token, ...(SYNONYMS[token] ?? [])].map(termRegExp)
    })
    i++
  }
  return terms
}

function titleFor(
  module: SearchableModule,
  descriptions?: Record<string, [string, string]>
): string {
  return module.title || descriptions?.[module.code]?.[0] || ""
}

function descriptionFor(
  module: SearchableModule,
  descriptions?: Record<string, [string, string]>
): string {
  return descriptions?.[module.code]?.[1] ?? ""
}

/**
 * Ranks modules against a query.
 *
 * - Code-shaped queries ("cz20") keep today's code-then-title order: exact code,
 *   code prefix, code contains, title, description.
 * - Queries of three characters or fewer match word starts in titles only, so
 *   "ai" does not match "painting" or "sustainability".
 * - Longer queries require every term (or one of its synonyms) to match a word
 *   start in the title or the description. A term found in the title is
 *   preferred; a module that needed its description to match ranks after the
 *   title-only matches.
 */
export function searchModules<T extends SearchableModule>(
  modules: T[],
  query: string,
  descriptions?: Record<string, [string, string]>
): { results: T[]; matchedBy: Record<string, SearchMatch> } {
  const trimmed = query.trim()
  if (!trimmed) return { results: [], matchedBy: {} }

  const lower = trimmed.toLowerCase()
  const matchedBy: Record<string, SearchMatch> = {}

  if (CODE_QUERY_RE.test(lower)) {
    const ranked: Array<{ module: T; rank: number }> = []
    for (const module of modules) {
      const code = module.code.toLowerCase()
      const title = titleFor(module, descriptions).toLowerCase()
      const description = descriptionFor(module, descriptions).toLowerCase()

      let rank: number | undefined
      let matched: SearchMatch | undefined
      if (code === lower) {
        rank = RANK.exactCode
        matched = "code"
      } else if (code.startsWith(lower)) {
        rank = RANK.codePrefix
        matched = "code"
      } else if (code.includes(lower)) {
        rank = RANK.codeContains
        matched = "code"
      } else if (title.includes(lower)) {
        rank = RANK.title
        matched = "title"
      } else if (description.includes(lower)) {
        rank = RANK.description
        matched = "description"
      }

      if (rank !== undefined && matched) {
        ranked.push({ module, rank })
        matchedBy[module.code] = matched
      }
    }
    ranked.sort((a, b) => a.rank - b.rank)
    return { results: ranked.map((entry) => entry.module), matchedBy }
  }

  const terms = queryTerms(trimmed)
  if (terms.length === 0) return { results: [], matchedBy: {} }

  const short = trimmed.replace(/\s+/g, "").length <= 3
  const ranked: Array<{ module: T; rank: number }> = []

  for (const module of modules) {
    const title = titleFor(module, descriptions)
    const description = short ? "" : descriptionFor(module, descriptions)

    let inTitle = true
    let matched = true

    for (const term of terms) {
      const termInTitle = term.alternatives.some((re) => re.test(title))
      const termInDescription = description
        ? term.alternatives.some((re) => re.test(description))
        : false

      if (!termInTitle) inTitle = false
      if (!termInTitle && !termInDescription) {
        matched = false
        break
      }
    }

    if (!matched) continue

    if (inTitle) {
      ranked.push({ module, rank: RANK.title })
      matchedBy[module.code] = "title"
    } else {
      ranked.push({ module, rank: RANK.description })
      matchedBy[module.code] = "description"
    }
  }

  ranked.sort((a, b) => a.rank - b.rank)
  return { results: ranked.map((entry) => entry.module), matchedBy }
}

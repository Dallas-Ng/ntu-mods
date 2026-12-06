/**
 * Rule-based intent parser for module search.
 *
 * Turns the phrases students actually type ("easy bde with no exam on friday")
 * into the filters the site already has, and leaves everything else as
 * keywords. Pure and framework-free so `/mods`, the landing pages, the MCP
 * server and WebMCP share one interpretation.
 */

import { MODULE_LABELS } from "@/lib/module-labels"
import { getTopic } from "@/lib/module-topics"

export type ModuleLabelId = (typeof MODULE_LABELS)[number]["id"]

export interface SearchChip {
  id: string
  label: string
}

export interface SearchIntent {
  /** Keywords left after recognised phrases were removed. */
  text: string
  moduleType?: "GLOAD"
  moduleLabels: ModuleLabelId[]
  /** 1 = Monday ... 7 = Sunday. */
  excludeDays: number[]
  au?: number
  topic?: string
  /** Words we cannot measure, kept so the UI can say so. */
  unmeasurable: string[]
  chips: SearchChip[]
}

interface Token {
  raw: string
  lower: string
  consumed: boolean
}

interface Parsed {
  moduleType?: "GLOAD"
  labels: Set<ModuleLabelId>
  days: Set<number>
  au?: number
  topic?: string
  unmeasurable: string[]
}

const WEEKDAYS: Array<{ day: number; label: string; names: string[] }> = [
  { day: 1, label: "Monday", names: ["monday", "mon"] },
  { day: 2, label: "Tuesday", names: ["tuesday", "tue", "tues"] },
  { day: 3, label: "Wednesday", names: ["wednesday", "wed"] },
  { day: 4, label: "Thursday", names: ["thursday", "thu", "thur", "thurs"] },
  { day: 5, label: "Friday", names: ["friday", "fri"] },
  { day: 6, label: "Saturday", names: ["saturday", "sat"] },
  { day: 7, label: "Sunday", names: ["sunday", "sun"] }
]

const STOPWORDS = new Set(["with", "and", "on", "modules", "module", "mods"])

const UNMEASURABLE = [
  "low effort",
  "easy",
  "chill",
  "slack",
  "light",
  "fun",
  "interesting"
]

interface Rule {
  length: number
  matches: (tokens: Token[], i: number) => boolean
  apply: (parsed: Parsed, tokens: Token[], i: number) => void
}

function sequence(words: string[], apply: (parsed: Parsed) => void): Rule {
  return {
    length: words.length,
    matches: (tokens, i) =>
      words.every(
        (word, offset) =>
          tokens[i + offset] !== undefined &&
          !tokens[i + offset].consumed &&
          tokens[i + offset].lower === word
      ),
    apply
  }
}

/** One rule per phrase, all sharing the same effect. */
function sequences(
  phrases: string[][],
  apply: (parsed: Parsed) => void
): Rule[] {
  return phrases.map((words) => sequence(words, apply))
}

function normalizeToken(raw: string): string {
  return raw.toLowerCase().replace(/^[^\p{L}\p{N}/]+|[^\p{L}\p{N}/]+$/gu, "")
}

function tokenize(query: string): Token[] {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((raw) => ({
      raw,
      lower: normalizeToken(raw),
      consumed: false
    }))
}

const RULES: Rule[] = [
  // Days: "not on Friday", "no Friday", "Friday free", "free Friday", and
  // "on Friday" as in "no exam on Friday".
  ...WEEKDAYS.flatMap((weekday) =>
    weekday.names.flatMap((name) =>
      [
        ["not", "on", name],
        ["no", name],
        [name, "free"],
        ["free", name],
        ["on", name]
      ].map((words) =>
        sequence(words, (parsed) => parsed.days.add(weekday.day))
      )
    )
  ),
  // Labels and module type.
  ...sequences([["bde"], ["bdes"], ["broadening"]], (parsed) => {
    parsed.moduleType = "GLOAD"
  }),
  ...sequences(
    [
      ["no", "exam"],
      ["no", "exams"],
      ["without", "exam"],
      ["without", "exams"],
      ["exam", "free"],
      ["exams", "free"],
      ["no", "final"],
      ["no", "finals"]
    ],
    (parsed) => parsed.labels.add("noExam")
  ),
  ...sequences(
    [
      ["no", "prereq"],
      ["no", "prereqs"],
      ["no", "prerequisite"],
      ["no", "prerequisites"]
    ],
    (parsed) => parsed.labels.add("noPrerequisites")
  ),
  ...sequences([["pass/fail"], ["pass", "fail"]], (parsed) =>
    parsed.labels.add("passFail")
  ),
  // Topics that map to a landing page. Other topic words stay as keywords.
  ...sequences([["language"], ["languages"]], (parsed) => {
    parsed.topic = "languages"
  }),
  ...sequences([["sport"], ["sports"]], (parsed) => {
    parsed.topic = "sports"
  }),
  // Words we cannot turn into a filter.
  ...UNMEASURABLE.map((phrase) =>
    sequence(phrase.split(" "), (parsed) => {
      parsed.unmeasurable.push(phrase)
    })
  ),
  // AU, either "3 au" or "4au".
  {
    length: 2,
    matches: (tokens, i) =>
      tokens[i + 1] !== undefined &&
      !tokens[i].consumed &&
      !tokens[i + 1].consumed &&
      /^[1-9]$/.test(tokens[i].lower) &&
      tokens[i + 1].lower === "au",
    apply: (parsed, tokens, i) => {
      parsed.au = Number(tokens[i].lower)
    }
  },
  {
    length: 1,
    matches: (tokens, i) =>
      !tokens[i].consumed && /^[1-9]au$/.test(tokens[i].lower),
    apply: (parsed, tokens, i) => {
      parsed.au = Number(tokens[i].lower.replace("au", ""))
    }
  }
]

const SORTED_RULES = [...RULES].sort((a, b) => b.length - a.length)

function chipLabelForDay(day: number): string {
  return WEEKDAYS.find((weekday) => weekday.day === day)?.label ?? String(day)
}

export function parseSearchIntent(query: string): SearchIntent {
  const tokens = tokenize(query)
  const parsed: Parsed = {
    labels: new Set(),
    days: new Set(),
    unmeasurable: []
  }

  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].consumed) continue
    for (const rule of SORTED_RULES) {
      if (!rule.matches(tokens, i)) continue
      rule.apply(parsed, tokens, i)
      for (let offset = 0; offset < rule.length; offset++) {
        tokens[i + offset].consumed = true
      }
      i += rule.length - 1
      break
    }
  }

  const intentParsed = Boolean(
    parsed.moduleType ||
    parsed.labels.size > 0 ||
    parsed.days.size > 0 ||
    parsed.au ||
    parsed.topic ||
    parsed.unmeasurable.length > 0
  )

  const text = tokens
    .filter(
      (token) =>
        !token.consumed && !(intentParsed && STOPWORDS.has(token.lower))
    )
    .map((token) => token.raw)
    .join(" ")
    .trim()

  const moduleLabels = MODULE_LABELS.map((label) => label.id).filter((id) =>
    parsed.labels.has(id)
  )
  const excludeDays = [...parsed.days].sort((a, b) => a - b)
  const unmeasurable = [...new Set(parsed.unmeasurable)]

  const chips: SearchChip[] = []
  if (parsed.moduleType === "GLOAD") {
    chips.push({ id: "bde", label: "BDE" })
  }
  for (const { id, label } of MODULE_LABELS) {
    if (parsed.labels.has(id)) chips.push({ id, label })
  }
  for (const day of excludeDays) {
    const label = chipLabelForDay(day)
    chips.push({ id: `notOn${label}`, label: `Not on ${label}` })
  }
  if (parsed.au) {
    chips.push({ id: `au${parsed.au}`, label: `${parsed.au} AU` })
  }
  if (parsed.topic) {
    const topic = getTopic(parsed.topic)
    chips.push({
      id: `topic-${parsed.topic}`,
      label: topic?.name ?? parsed.topic
    })
  }

  return {
    text,
    ...(parsed.moduleType ? { moduleType: parsed.moduleType } : {}),
    moduleLabels,
    excludeDays,
    ...(parsed.au ? { au: parsed.au } : {}),
    ...(parsed.topic ? { topic: parsed.topic } : {}),
    unmeasurable,
    chips
  }
}

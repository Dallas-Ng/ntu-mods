"use client"

import { X } from "lucide-react"

import type { ModuleLabelId, SearchIntent } from "@/lib/search-intent"
import { getTopic } from "@/lib/module-topics"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { TextLink } from "@/components/ui/text-link"

import { ACTIVE } from "./mods-filter-shared"

const LABEL_PHRASE: Record<ModuleLabelId, string> = {
  noExam: "no exam in the timetable",
  noPrerequisites: "no prerequisites",
  passFail: "Pass/Fail graded"
}

const DAY_NAME = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday"
]

const DAY_NAMES: Record<string, string[]> = {
  Monday: ["monday", "mon"],
  Tuesday: ["tuesday", "tue", "tues"],
  Wednesday: ["wednesday", "wed"],
  Thursday: ["thursday", "thu", "thur", "thurs"],
  Friday: ["friday", "fri"],
  Saturday: ["saturday", "sat"],
  Sunday: ["sunday", "sun"]
}

const TOPIC_WORDS: Record<string, string[]> = {
  languages: ["language", "languages"],
  sports: ["sport", "sports"]
}

function joinWithAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ""
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
}

/** The whole interpretation as a sentence, kept for screen readers. */
export function describeIntent(intent: SearchIntent): string {
  const topic = intent.topic ? getTopic(intent.topic) : undefined
  const topicName = topic?.name.toLowerCase() ?? intent.topic

  const head = intent.moduleType
    ? topicName
      ? `${topicName} BDEs`
      : "BDEs"
    : topicName
      ? `${topicName} modules`
      : "modules"

  const parts: string[] = [
    ...intent.moduleLabels.map((id) => LABEL_PHRASE[id]),
    ...intent.excludeDays.map((day) => `no ${DAY_NAME[day]} classes`)
  ]
  if (intent.au) parts.push(`${intent.au} AU`)

  return `Showing ${head}${parts.length > 0 ? ` with ${joinWithAnd(parts)}` : ""}.`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * The words a chip was parsed from, longest first so "no exams" is removed
 * before "no exam" and "not on friday" before "on friday".
 */
function phrasesForChip(chipId: string): string[] {
  if (chipId === "bde") return ["broadening", "bdes", "bde"]
  if (chipId === "noExam")
    return [
      "without exams",
      "without exam",
      "no exams",
      "no exam",
      "exams free",
      "exam free",
      "no finals",
      "no final"
    ]
  if (chipId === "noPrerequisites")
    return ["no prerequisites", "no prerequisite", "no prereqs", "no prereq"]
  if (chipId === "passFail") return ["pass/fail", "pass fail"]

  const au = /^au([1-9])$/.exec(chipId)
  if (au) return [`${au[1]} au`, `${au[1]}au`]

  if (chipId.startsWith("notOn")) {
    const day = chipId.slice("notOn".length)
    const names = DAY_NAMES[day] ?? [day.toLowerCase()]
    return names
      .flatMap((name) => [
        `not on ${name}`,
        `no ${name}`,
        `${name} free`,
        `free ${name}`,
        `on ${name}`
      ])
      .sort((a, b) => b.length - a.length)
  }

  if (chipId.startsWith("topic-")) {
    const slug = chipId.slice("topic-".length)
    const topic = getTopic(slug)
    return [
      ...(TOPIC_WORDS[slug] ?? []),
      ...(topic ? [topic.name.toLowerCase()] : [slug])
    ].sort((a, b) => b.length - a.length)
  }

  return []
}

/**
 * Removes the phrase a chip was parsed from, leaving the rest of the search box
 * alone. Returns the term unchanged if no phrase is found, so a chip that came
 * from somewhere else never deletes unrelated words.
 */
export function removeIntentPhrase(term: string, chipId: string): string {
  for (const phrase of phrasesForChip(chipId)) {
    const pattern = new RegExp(
      `(^|[^\\p{L}\\p{N}])${escapeRegExp(phrase).replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])`,
      "iu"
    )
    const next = term.replace(pattern, "$1")
    if (next !== term) return next.replace(/\s+/g, " ").trim()
  }
  return term
}

/**
 * What the parser understood, as removable chips. A fragment rather than a row:
 * the filter rows render it as their first children, so the chips share their
 * wrapping and line up with the filter pills.
 */
export const ModsSearchIntentChips = ({
  intent,
  onRemove
}: {
  intent: SearchIntent
  onRemove: (chipId: string) => void
}) => {
  if (intent.chips.length === 0) return null

  return (
    <>
      {intent.chips.map((chip) => (
        <Button
          key={chip.id}
          variant="outline"
          size="sm"
          className={cn("max-w-full rounded-full", ACTIVE)}
          aria-label={`Remove ${chip.label} from search`}
          onClick={() => onRemove(chip.id)}>
          <span className="truncate">{chip.label}</span>
          <X className="size-4" />
        </Button>
      ))}
    </>
  )
}

/**
 * What the chips cannot show: the words the parser could not measure, plus the
 * sentence describing the whole interpretation for screen readers, since the
 * visible chips read as a list of labels rather than as one sentence.
 */
const ModsSearchIntent = ({ intent }: { intent: SearchIntent }) => {
  if (intent.chips.length === 0 && intent.unmeasurable.length === 0) {
    return null
  }

  const words = intent.unmeasurable.map((word) => `"${word}"`).join(", ")

  return (
    <div className="space-y-2">
      {intent.chips.length > 0 && (
        <p className="sr-only">{describeIntent(intent)}</p>
      )}

      {intent.unmeasurable.length > 0 && (
        <p className="text-muted-foreground text-xs">
          {words}{" "}
          {intent.unmeasurable.length === 1
            ? "is not something we can measure yet."
            : "are not things we can measure yet."}{" "}
          See how students judge workload in{" "}
          <TextLink href="/articles/easy-bde-at-ntu" arrow>
            Easy BDEs at NTU
          </TextLink>
        </p>
      )}
    </div>
  )
}

export default ModsSearchIntent

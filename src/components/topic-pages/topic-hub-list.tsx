"use client"

import { useMemo, useRef, useState } from "react"

import { formatCount } from "@/lib/format"
import { cn } from "@/lib/utils"
import { Button, buttonVariants } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { SearchField } from "@/components/ui/search-field"
import { CardCta, LinkArrow } from "@/components/ui/text-link"
import { useFocusOnSlash } from "@/components/mods/mods-search-input"

export interface HubTopicCard {
  path: string
  name: string
  summary: string
  count: number
  cta: string
  /** Lower-case slug and search aliases from `MODULE_TOPICS`. */
  aliases: string[]
}

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Lower case, collapse whitespace, trim punctuation at the edges. */
const normaliseQuery = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")

function matchTopics(topics: HubTopicCard[], rawQuery: string): HubTopicCard[] {
  const query = normaliseQuery(rawQuery)
  if (!query) return topics

  const words = query.split(" ")
  const wordPatterns = words.map(
    (word) => new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(word)}`, "u")
  )

  const ranked: { topic: HubTopicCard; tier: number; index: number }[] = []

  for (let index = 0; index < topics.length; index++) {
    const topic = topics[index]
    const nameLower = topic.name.toLowerCase()
    const summaryLower = topic.summary.toLowerCase()
    const primaryTexts = [nameLower, ...topic.aliases]
    const allTexts = [...primaryTexts, summaryLower]

    if (nameLower === query || topic.aliases.includes(query)) {
      ranked.push({ topic, tier: 0, index })
    } else if (
      wordPatterns.every((re) => primaryTexts.some((text) => re.test(text)))
    ) {
      ranked.push({ topic, tier: 1, index })
    } else if (
      wordPatterns.every((re) => allTexts.some((text) => re.test(text)))
    ) {
      ranked.push({ topic, tier: 2, index })
    }
  }

  if (ranked.length > 0) {
    return ranked
      .sort((a, b) => a.tier - b.tier || a.index - b.index)
      .map((entry) => entry.topic)
  }

  // Fallback for mid-word substrings (e.g. "security" inside "cybersecurity").
  return topics.filter((topic) => {
    const haystack = [
      topic.name.toLowerCase(),
      ...topic.aliases,
      topic.summary.toLowerCase()
    ].join(" ")
    return words.every((word) => haystack.includes(word))
  })
}

const TopicHubList = ({ topics }: { topics: HubTopicCard[] }) => {
  const [query, setQuery] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  useFocusOnSlash(inputRef)

  const trimmed = query.trim()
  const filtered = useMemo(() => matchTopics(topics, query), [topics, query])

  return (
    <div className="space-y-3">
      <SearchField
        ref={inputRef}
        className={cn(trimmed.length > 0 && "ring-ring rounded-md ring-1")}
        autoComplete="off"
        aria-label="Search topics"
        placeholder="Search topics, e.g. AI, fintech, startups, climate…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      {trimmed.length > 0 && (
        <p role="status" className="text-muted-foreground text-sm tabular-nums">
          {filtered.length === 1
            ? `1 of ${formatCount(topics.length)} topics`
            : `${formatCount(filtered.length)} of ${formatCount(topics.length)} topics`}
        </p>
      )}

      {filtered.length === 0 ? (
        <div
          className={cn(
            cardVariants(),
            "flex flex-col items-center gap-3 p-6 text-center"
          )}>
          <p className="text-sm font-medium">
            No topics match &ldquo;{trimmed}&rdquo;
          </p>
          <p className="text-muted-foreground text-sm">
            Try a broader word, or search every NTU module instead.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("")
                inputRef.current?.focus()
              }}>
              Clear search
            </Button>
            <a
              href={`/mods?searchTerm=${encodeURIComponent(trimmed)}`}
              className={cn(buttonVariants({ size: "sm" }), "group gap-1.5")}>
              Search all modules
              <LinkArrow />
            </a>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((topic) => (
            <a
              key={topic.path}
              href={topic.path}
              className={cn(
                cardVariants({ interactive: true }),
                "group flex flex-col p-4"
              )}>
              <span className="text-base font-semibold">{topic.name}</span>
              <span className="text-muted-foreground mt-1 text-sm text-pretty">
                {topic.summary}
              </span>
              <span className="text-muted-foreground mt-3 text-xs tabular-nums">
                {formatCount(topic.count)} modules
              </span>
              <span className="mt-auto pt-3">
                <CardCta>{topic.cta}</CardCta>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

export default TopicHubList

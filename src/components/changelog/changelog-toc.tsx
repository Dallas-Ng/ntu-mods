"use client"

import { useEffect, useState } from "react"

import ArticleToc, {
  MobileSectionDropdown
} from "@/components/articles/article-toc"

export type ChangelogHeading = {
  id: string
  depth: number
  text: string
  group: string
  count: number
}

// Dispatched by the /changelog page script with the new filter slug as
// `detail` after it filters the cards and updates ?filter=.
export const CHANGELOG_FILTER_EVENT = "ntumods:changelog-filter"

const EMPTY_HEADINGS: ChangelogHeading[] = []

/**
 * The headings for the active filter. Starts from "all" to match the server
 * render, then follows ?filter= and the page script's filter event.
 */
const useFilteredHeadings = (byFilter: Record<string, ChangelogHeading[]>) => {
  const [slug, setSlug] = useState("all")

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("filter")
    if (initial && initial in byFilter) setSlug(initial)

    const onFilter = (event: Event) => {
      const next = (event as CustomEvent<string>).detail
      setSlug(next in byFilter ? next : "all")
    }

    window.addEventListener(CHANGELOG_FILTER_EVENT, onFilter)
    return () => window.removeEventListener(CHANGELOG_FILTER_EVENT, onFilter)
  }, [byFilter])

  return byFilter[slug] ?? byFilter.all ?? EMPTY_HEADINGS
}

interface Props {
  headingsByFilter: Record<string, ChangelogHeading[]>
}

/** ArticleToc listing only the quarters the active filter leaves visible. */
export const ChangelogToc = ({ headingsByFilter }: Props) => (
  <ArticleToc headings={useFilteredHeadings(headingsByFilter)} />
)

/**
 * MobileSectionDropdown listing only the quarters the active filter leaves
 * visible.
 */
export const ChangelogMobileSections = ({ headingsByFilter }: Props) => (
  <MobileSectionDropdown headings={useFilteredHeadings(headingsByFilter)} />
)

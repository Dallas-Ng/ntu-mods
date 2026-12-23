"use client"

import { useEffect, useState } from "react"

import {
  CHANGELOG_SEEN_EVENT,
  countUnseenChangelog,
  readChangelogIdsFromDocument,
  readSeenChangelogId
} from "@/lib/changelog-unseen"

import { useHydrated } from "./use-hydrated"

// The ids are composite content hashes (`<baseHash>:<itemCount>`), so they
// change when a release's title, date or items do. BaseLayout writes them into
// the document, keeping the release notes (JSX) out of every page's
// JavaScript. Module scripts run after parsing, so the element is there by the
// time this module evaluates; during SSR there is no document, and an empty
// list just means no "new" badge rather than a crash.
const CHANGELOG_IDS = readChangelogIdsFromDocument()

const computeUnseen = (): number =>
  countUnseenChangelog(CHANGELOG_IDS, readSeenChangelogId())

// Read-only: only the /changelog page script marks releases seen, after it has
// shown their "New" badges. This hook can hydrate before that script runs, so
// writing the marker here would hide them.
export function useChangelogUnseenCount() {
  const hydrated = useHydrated()
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!hydrated) return
    setCount(computeUnseen())

    const sync = () => setCount(computeUnseen())
    window.addEventListener(CHANGELOG_SEEN_EVENT, sync)
    window.addEventListener("storage", sync)
    return () => {
      window.removeEventListener(CHANGELOG_SEEN_EVENT, sync)
      window.removeEventListener("storage", sync)
    }
  }, [hydrated])

  return count
}

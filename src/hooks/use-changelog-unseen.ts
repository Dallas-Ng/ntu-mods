"use client"

import { useEffect, useState } from "react"

import {
  CHANGELOG_SEEN_EVENT,
  CHANGELOG_SEEN_KEY,
  countUnseenChangelog,
  readChangelogIdsFromDocument,
  readSeenChangelogId
} from "@/lib/changelog-unseen"

import { useHydrated } from "./use-hydrated"
import { usePathname } from "./use-pathname"

// The ids are composite content hashes (`<baseHash>:<itemCount>`), so they
// change when a release's title, date or items do. BaseLayout writes them into
// the document, keeping the release notes (JSX) out of every page's
// JavaScript. Module scripts run after parsing, so the element is there by the
// time this module evaluates; during SSR there is no document, and an empty
// list just means no "new" badge rather than a crash.
const CHANGELOG_IDS = readChangelogIdsFromDocument()
const LATEST_CHANGELOG_ID = CHANGELOG_IDS[0]

const computeUnseen = (): number =>
  countUnseenChangelog(CHANGELOG_IDS, readSeenChangelogId())

export function useChangelogUnseenCount() {
  const hydrated = useHydrated()
  const [count, setCount] = useState(0)
  const pathname = usePathname()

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

  useEffect(() => {
    if (!pathname.startsWith("/changelog") || !LATEST_CHANGELOG_ID) return
    try {
      localStorage.setItem(CHANGELOG_SEEN_KEY, LATEST_CHANGELOG_ID)
    } catch {}
    setCount(0)
    window.dispatchEvent(new Event(CHANGELOG_SEEN_EVENT))
  }, [pathname])

  return count
}

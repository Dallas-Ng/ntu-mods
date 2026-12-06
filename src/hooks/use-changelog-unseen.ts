"use client"

import { useEffect, useState } from "react"

import { useHydrated } from "./use-hydrated"
import { usePathname } from "./use-pathname"

const SEEN_KEY = "changelog-last-seen"
const SEEN_EVENT = "ntumods:changelog-seen"
const IDS_ELEMENT_ID = "changelog-ids"

// The ids are content hashes, so they only change when a release does.
// BaseLayout writes them into the document, keeping the release notes (JSX)
// out of every page's JavaScript. Module scripts run after parsing, so the
// element is there by the time this module evaluates; during SSR there is no
// document, and an empty list just means no "new" badge rather than a crash.
const readChangelogIds = (): string[] => {
  if (typeof document === "undefined") return []
  const el = document.getElementById(IDS_ELEMENT_ID)
  if (!el?.textContent) return []
  try {
    const ids: unknown = JSON.parse(el.textContent)
    return Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === "string")
      : []
  } catch {
    return []
  }
}

const CHANGELOG_IDS = readChangelogIds()
const LATEST_CHANGELOG_ID = CHANGELOG_IDS[0]

const countUnseen = (seenId: string | null): number => {
  if (seenId === null) return CHANGELOG_IDS.length
  const idx = CHANGELOG_IDS.indexOf(seenId)
  return idx === -1 ? CHANGELOG_IDS.length : idx
}

const readSeenId = (): string | null => {
  if (typeof window === "undefined") return null
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

const computeUnseen = (): number => countUnseen(readSeenId())

// Read once at module load, before any effect marks the changelog as seen,
// so the changelog page can still flag the releases that were new on arrival.
// Full page loads only (no client router), so this is fresh per visit.
const seenIdOnLoad = readSeenId()

export const UNSEEN_CHANGELOG_IDS = new Set(
  CHANGELOG_IDS.slice(0, countUnseen(seenIdOnLoad))
)

export function useChangelogUnseenCount() {
  const hydrated = useHydrated()
  const [count, setCount] = useState(0)
  const pathname = usePathname()

  useEffect(() => {
    if (!hydrated) return
    setCount(computeUnseen())

    const sync = () => setCount(computeUnseen())
    window.addEventListener(SEEN_EVENT, sync)
    window.addEventListener("storage", sync)
    return () => {
      window.removeEventListener(SEEN_EVENT, sync)
      window.removeEventListener("storage", sync)
    }
  }, [hydrated])

  useEffect(() => {
    if (!pathname.startsWith("/changelog") || !LATEST_CHANGELOG_ID) return
    try {
      localStorage.setItem(SEEN_KEY, LATEST_CHANGELOG_ID)
    } catch {}
    setCount(0)
    window.dispatchEvent(new Event(SEEN_EVENT))
  }, [pathname])

  return count
}

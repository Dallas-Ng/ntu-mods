export const CHANGELOG_SEEN_KEY = "changelog-last-seen"
export const CHANGELOG_SEEN_EVENT = "ntumods:changelog-seen"
export const CHANGELOG_IDS_ELEMENT_ID = "changelog-ids"

const CHANGELOG_ID_PATTERN = /^(.+):(\d+)$/

const parseChangelogId = (
  id: string
): { baseId: string; count: number | null } => {
  const match = CHANGELOG_ID_PATTERN.exec(id)
  if (!match) return { baseId: id, count: null }

  const count = Number(match[2])
  if (!Number.isSafeInteger(count)) return { baseId: id, count: null }

  return { baseId: match[1], count }
}

export const countUnseenChangelog = (
  releaseIds: readonly string[],
  seenId: string | null
): number => {
  if (releaseIds.length === 0) return 0
  if (seenId === null) return 1

  const seen = parseChangelogId(seenId)
  const idx = releaseIds.findIndex(
    (id) => parseChangelogId(id).baseId === seen.baseId
  )
  if (idx === -1) return 1

  const currentCount = parseChangelogId(releaseIds[idx]).count
  if (
    seen.count !== null &&
    currentCount !== null &&
    currentCount > seen.count
  ) {
    return idx + 1
  }

  return idx
}

export const readChangelogIdsFromDocument = (doc?: Document): string[] => {
  const target = doc ?? (typeof document === "undefined" ? null : document)
  if (!target) return []
  const el = target.getElementById(CHANGELOG_IDS_ELEMENT_ID)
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

export const readSeenChangelogId = (): string | null => {
  if (typeof window === "undefined") return null
  try {
    return localStorage.getItem(CHANGELOG_SEEN_KEY)
  } catch {
    return null
  }
}

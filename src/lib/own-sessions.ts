const sessionKey = (s: Index) => `${s.type} ${s.day} ${s.time}`

/**
 * The classes that tell an index apart: every session except those all indexes
 * share (usually the lectures). A module with one index keeps them all.
 */
export function ownSessions(indexes: Record<string, Index[]>) {
  const lists = Object.values(indexes)
  const shared = new Set(
    lists.length > 1
      ? lists[0]
          .map(sessionKey)
          .filter((k) => lists.every((l) => l.some((s) => sessionKey(s) === k)))
      : []
  )
  const out: Record<string, Index[]> = {}
  for (const [key, list] of Object.entries(indexes)) {
    // NTU lists a class once per set of weeks; show each slot once.
    const seen = new Set<string>()
    out[key] = list
      .filter((s) => !shared.has(sessionKey(s)))
      .filter((s) => {
        const k = sessionKey(s)
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time))
  }
  return out
}

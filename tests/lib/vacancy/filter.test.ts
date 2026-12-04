import { describe, expect, it } from "vitest"

import type { VacancyFeed } from "@/lib/vacancy/feed"
import { withoutFullIndexes } from "@/lib/vacancy/filter"

const SEM = "2026_2"

const indexesOf = (keys: string[]): Indexes =>
  Object.fromEntries(keys.map((key) => [key, []]))

const feedOf = (
  semester: string | null,
  courses: VacancyFeed["courses"]
): VacancyFeed => ({
  semester,
  mode: "term",
  intervalMinutes: 60,
  courses
})

describe("withoutFullIndexes", () => {
  const allIndexes: Record<string, Indexes> = {
    A: indexesOf(["1", "2"]),
    B: indexesOf(["3"])
  }

  it("returns the input unchanged when there is no feed", () => {
    expect(withoutFullIndexes(allIndexes, null, SEM, [])).toBe(allIndexes)
  })

  it("returns the input unchanged when the feed is for another semester", () => {
    const feed = feedOf("2025_1", {
      A: { at: 0, indexes: { "1": [0, 0] } }
    })
    expect(withoutFullIndexes(allIndexes, feed, SEM, [])).toBe(allIndexes)
  })

  it("keeps every index of a locked module", () => {
    const feed = feedOf(SEM, {
      A: { at: 0, indexes: { "1": [0, 0] } }
    })
    expect(withoutFullIndexes(allIndexes, feed, SEM, ["A"])).toBe(allIndexes)
  })

  it("keeps an index NTU does not list", () => {
    const feed = feedOf(SEM, {
      A: { at: 0, indexes: { "1": [0, 0] } }
    })
    const result = withoutFullIndexes(allIndexes, feed, SEM, [])
    expect(Object.keys(result.A)).toEqual(["2"])
  })

  it("drops a full index and keeps the rest", () => {
    const feed = feedOf(SEM, {
      A: { at: 0, indexes: { "1": [0, 3], "2": [4, 0] } }
    })
    const result = withoutFullIndexes(allIndexes, feed, SEM, [])
    expect(Object.keys(result.A)).toEqual(["2"])
    // The module NTU does not list at all is untouched.
    expect(result.B).toBe(allIndexes.B)
    // The input is not mutated.
    expect(Object.keys(allIndexes.A)).toEqual(["1", "2"])
  })

  it("keeps every index of a module whose indexes are all full", () => {
    const feed = feedOf(SEM, {
      A: { at: 0, indexes: { "1": [0, 0], "2": [0, 1] } }
    })
    expect(withoutFullIndexes(allIndexes, feed, SEM, [])).toBe(allIndexes)
  })
})

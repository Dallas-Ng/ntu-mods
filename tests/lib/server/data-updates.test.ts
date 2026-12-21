import { describe, expect, it } from "vitest"

import { CHANGELOG } from "@/config/changelog-data"
import rawDataUpdates from "@/data/data-updates.json"
import { getDataUpdates, type DataUpdateKind } from "@/lib/server/data-updates"

const VALID_KINDS = new Set<DataUpdateKind>(["courses", "timetables", "exams"])

describe("getDataUpdates", () => {
  const updates = getDataUpdates()

  it("returns entries sorted newest first", () => {
    for (let i = 1; i < updates.length; i++) {
      expect(updates[i - 1].date >= updates[i].date).toBe(true)
    }
  })

  it("assigns a unique slug to every entry", () => {
    const slugs = updates.map((entry) => entry.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it("links every entry to /changelog/data#<slug>", () => {
    for (const entry of updates) {
      expect(entry.href.startsWith("/changelog/data#")).toBe(true)
      expect(entry.href).toBe(`/changelog/data#${entry.slug}`)
    }
  })

  it("includes both automated and historical Data entries", () => {
    const expectedAutomated = rawDataUpdates.length
    const expectedHistorical = CHANGELOG.filter((release) =>
      release.items.some((item) => item.category === "Data")
    ).length

    expect(expectedAutomated).toBeGreaterThan(0)
    expect(expectedHistorical).toBeGreaterThan(0)
    expect(updates.length).toBe(expectedAutomated + expectedHistorical)
  })

  it("gives every item a valid kind", () => {
    for (const entry of updates) {
      expect(entry.items.length).toBeGreaterThan(0)
      for (const item of entry.items) {
        expect(VALID_KINDS.has(item.kind)).toBe(true)
      }
    }
  })
})

import { describe, expect, it } from "vitest"

import { CHANGELOG, CHANGELOG_IDS } from "@/config/changelog-data"
import { countUnseenChangelog } from "@/lib/changelog-unseen"

describe("countUnseenChangelog", () => {
  const ids = ["new:3", "mid:2", "old:1"]

  it("returns 0 for an empty release list", () => {
    expect(countUnseenChangelog([], null)).toBe(0)
    expect(countUnseenChangelog([], "new:3")).toBe(0)
  })

  it("caps brand-new users and unrecognized ids at 1", () => {
    expect(countUnseenChangelog(ids, null)).toBe(1)
    expect(countUnseenChangelog(ids, "gone:2")).toBe(1)
    expect(countUnseenChangelog(ids, "gone")).toBe(1)
  })

  it("counts newer releases for both composite and legacy seen ids", () => {
    expect(countUnseenChangelog(ids, "new:3")).toBe(0)
    expect(countUnseenChangelog(ids, "mid:2")).toBe(1)
    expect(countUnseenChangelog(ids, "old:1")).toBe(2)

    expect(countUnseenChangelog(ids, "new")).toBe(0)
    expect(countUnseenChangelog(ids, "mid")).toBe(1)
    expect(countUnseenChangelog(ids, "old")).toBe(2)
  })

  it("re-notifies when items are appended, but not when items are removed", () => {
    expect(countUnseenChangelog(["new:4", "mid:2"], "new:3")).toBe(1)
    expect(countUnseenChangelog(["top:1", "mid:4", "old:1"], "mid:3")).toBe(2)
    expect(countUnseenChangelog(["new:1", "mid:2"], "new:3")).toBe(0)
  })
})

describe("CHANGELOG ids", () => {
  it("appends each release's item count to its base hash", () => {
    for (const release of CHANGELOG) {
      expect(release.id).toMatch(
        new RegExp(`^[a-z0-9]+:${release.items.length}$`)
      )
    }
  })

  it("counts only releases with a card on /changelog", () => {
    const dataOnly = CHANGELOG.filter((release) =>
      release.items.every((item) => item.category === "Data")
    )
    expect(dataOnly.length).toBeGreaterThan(0)
    for (const { id } of dataOnly) expect(CHANGELOG_IDS).not.toContain(id)
  })
})

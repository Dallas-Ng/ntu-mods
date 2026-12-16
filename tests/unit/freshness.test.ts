import { describe, expect, it } from "vitest"

import {
  formatUpdatedDate,
  formatUpdatedRelative,
  formatUpdatedTooltip
} from "@/lib/freshness"

describe("formatUpdatedDate", () => {
  it("formats a YYYY-MM-DD date with fixed UTC month names", () => {
    expect(formatUpdatedDate("2026-12-16")).toBe("16 Dec 2026")
    expect(formatUpdatedDate("2026-09-03")).toBe("3 Sep 2026")
    expect(formatUpdatedDate("2027-01-31")).toBe("31 Jan 2027")
  })
})

describe("formatUpdatedRelative", () => {
  it("labels today and yesterday", () => {
    expect(formatUpdatedRelative("2026-12-16", "2026-12-16")).toBe(
      "Updated today"
    )
    expect(formatUpdatedRelative("2026-12-15", "2026-12-16")).toBe(
      "Updated yesterday"
    )
  })

  it("labels older dates in days", () => {
    expect(formatUpdatedRelative("2026-12-13", "2026-12-16")).toBe(
      "Updated 3 days ago"
    )
    expect(formatUpdatedRelative("2026-11-16", "2026-12-16")).toBe(
      "Updated 30 days ago"
    )
  })

  it("treats future dates as today", () => {
    expect(formatUpdatedRelative("2026-12-16", "2026-12-16")).toBe(
      "Updated today"
    )
    expect(formatUpdatedRelative("2026-12-17", "2026-12-16")).toBe(
      "Updated today"
    )
  })
})

describe("formatUpdatedTooltip", () => {
  it("describes the last data change date", () => {
    expect(formatUpdatedTooltip("2026-12-16")).toBe(
      "Data last changed 16 Dec 2026"
    )
  })
})

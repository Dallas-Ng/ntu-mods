// @vitest-environment jsdom
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type { ScrapeStatus } from "@/lib/server/admin/scrapes"
import type { CommandCenterStats } from "@/lib/server/admin/stats"
import CommandCenter from "@/components/command-center/command-center"

const now = Date.parse("2026-12-17T04:00:00Z")

const stats: CommandCenterStats = {
  generatedAt: new Date(now).toISOString(),
  tables: [],
  semesters: [],
  build: null,
  dataVersion: null,
  drift: [],
  vacancy: {
    latestAt: null,
    coursesTracked: 0,
    historyRows: 0,
    breaker: null,
    leaseHeld: false
  },
  switches: { mcpDisabled: false, vacancySweepDisabled: false },
  topArticles: []
}

const scrapes: ScrapeStatus = {
  runs: Array.from({ length: 10 }, (_, i) => ({
    id: i,
    url: `https://github.com/runs/${i}`,
    event: "schedule",
    startedAt: new Date(now - i * 86_400_000).toISOString(),
    durationMs: 500_000,
    outcome: "no-change" as const,
    failedStep: null
  })),
  nextRunAt: new Date(now + 3_600_000).toISOString(),
  pullRequest: null
}

describe("CommandCenter growing lists", () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    ;(
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement("div")
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it("shows five runs until expanded, then collapses again", () => {
    act(() =>
      root.render(createElement(CommandCenter, { stats, scrapes, now }))
    )
    const runsSection = [...container.querySelectorAll("section")].find((s) =>
      s.textContent?.includes("Recent runs")
    )!
    const rows = () => runsSection.querySelectorAll("tbody tr").length
    const toggle = () =>
      [...runsSection.querySelectorAll("button")].find((b) =>
        /Show (all|fewer)/.test(b.textContent ?? "")
      )!

    expect(rows()).toBe(5)
    expect(toggle().textContent).toBe("Show all 10 runs")
    act(() => toggle().click())
    expect(rows()).toBe(10)
    expect(toggle().textContent).toBe("Show fewer")
    act(() => toggle().click())
    expect(rows()).toBe(5)
  })
})

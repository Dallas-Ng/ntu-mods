import { afterEach, describe, expect, it, vi } from "vitest"

import { countReleasesInLast12Months } from "@/components/landing/landing-activity"
import { isStale } from "@/hooks/use-appearance-new"
import { monthGrid, mondayOf } from "@/lib/academic-calendar-days"
import {
  addDays,
  atTime,
  parseUtcDate,
  toIsoDate
} from "@/lib/academic-calendar-events"
import { formatUpdatedRelative } from "@/lib/freshness"
import { createIcs, formatIcsDate } from "@/lib/ics"
import { markdownFrontmatter } from "@/lib/markdown/metadata"
import { parseTime } from "@/lib/parse-time"
import {
  singaporeToday,
  singaporeWeekday,
  singaporeYear,
  toSingaporeIsoDate
} from "@/lib/singapore-time"
import {
  currentAYStart,
  moduleLastmod,
  moduleYearCutoff,
  versionedYearCutoff
} from "@/lib/sitemap-policy"
import { ntuVacancyPageOpen, vacancyModeFor } from "@/lib/vacancy/schedule"

const idx = (time: string): Index => ({
  key: "K",
  type: "LEC",
  group: "1",
  day: 1,
  time,
  venue: "LT1",
  remarks: "",
  duration: 2
})

afterEach(() => {
  vi.useRealTimers()
})

describe("Singapore time boundaries", () => {
  it("rolls over at SGT midnight in March", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-03-08T15:59:59Z"))
    expect(singaporeToday()).toBe("2026-03-08")
    expect(singaporeWeekday()).toBe(7)
    expect(singaporeYear()).toBe(2026)

    vi.setSystemTime(new Date("2026-03-08T16:00:00Z"))
    expect(singaporeToday()).toBe("2026-03-09")
    expect(singaporeWeekday()).toBe(1)
    expect(singaporeYear()).toBe(2026)
  })

  it("rolls over at SGT midnight in November", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-11-01T15:59:59Z"))
    expect(singaporeToday()).toBe("2026-11-01")
    expect(singaporeWeekday()).toBe(7)
    expect(singaporeYear()).toBe(2026)

    vi.setSystemTime(new Date("2026-11-01T16:00:00Z"))
    expect(singaporeToday()).toBe("2026-11-02")
    expect(singaporeWeekday()).toBe(1)
    expect(singaporeYear()).toBe(2026)
  })

  it("rolls the year over at SGT midnight on New Year's Eve", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-31T15:59:59Z"))
    expect(singaporeToday()).toBe("2026-12-31")
    expect(singaporeYear()).toBe(2026)

    vi.setSystemTime(new Date("2026-12-31T16:00:00Z"))
    expect(singaporeToday()).toBe("2027-01-01")
    expect(singaporeYear()).toBe(2027)
  })

  it("converts Date and UTC timestamps to the Singapore date", () => {
    expect(toSingaporeIsoDate("2026-03-08T15:59:59Z")).toBe("2026-03-08")
    expect(toSingaporeIsoDate(new Date("2026-03-08T16:00:00Z"))).toBe(
      "2026-03-09"
    )
    expect(toSingaporeIsoDate("2026-11-01T15:59:59Z")).toBe("2026-11-01")
    expect(toSingaporeIsoDate(new Date("2026-11-01T16:00:00Z"))).toBe(
      "2026-11-02"
    )
  })

  it("preserves date-only strings and offsets, and rejects ambiguous or invalid input", () => {
    expect(toSingaporeIsoDate("2026-12-16")).toBe("2026-12-16")
    expect(toSingaporeIsoDate("2026-12-16T00:30:00+08:00")).toBe("2026-12-16")
    expect(toSingaporeIsoDate("2026-12-16T00:30:00")).toBeNull()
    expect(toSingaporeIsoDate("2026-12-16 00:30:00")).toBeNull()
    expect(toSingaporeIsoDate("not-a-date")).toBeNull()
    expect(toSingaporeIsoDate("")).toBeNull()
    expect(toSingaporeIsoDate(new Date(Number.NaN))).toBeNull()
  })
})

describe("parseTime", () => {
  it("keeps floating timetable hours in UTC on epoch day 1970-01-01", () => {
    const { startTime, endTime } = parseTime(idx("0230-0330"))

    expect(startTime.toISOString()).toBe("1970-01-01T02:30:00.000Z")
    expect(endTime.toISOString()).toBe("1970-01-01T03:30:00.000Z")
  })
})

describe("academic calendar and ICS UTC dates", () => {
  it("adds calendar days by UTC date across month and leap-day boundaries", () => {
    expect(toIsoDate(addDays(parseUtcDate("2026-03-07"), 1))).toBe("2026-03-08")
    expect(toIsoDate(addDays(parseUtcDate("2026-03-07"), 2))).toBe("2026-03-09")
    expect(toIsoDate(addDays(parseUtcDate("2026-10-31"), 1))).toBe("2026-11-01")
    expect(toIsoDate(addDays(parseUtcDate("2026-10-31"), 2))).toBe("2026-11-02")
    expect(toIsoDate(addDays(parseUtcDate("2028-02-28"), 1))).toBe("2028-02-29")
    expect(toIsoDate(addDays(parseUtcDate("2028-02-28"), 2))).toBe("2028-03-01")
  })

  it("formats floating times without shifting them", () => {
    expect(formatIcsDate(atTime(parseUtcDate("2026-03-08"), "02:30"))).toBe(
      "20260308T023000"
    )
    expect(formatIcsDate(atTime(parseUtcDate("2026-11-01"), "01:30"))).toBe(
      "20261101T013000"
    )
  })

  it.each([
    { year: 2026, month: 3, days: 31 },
    { year: 2026, month: 11, days: 30 },
    { year: 2028, month: 2, days: 29 }
  ])(
    "builds every day of $year-$month exactly once",
    ({ year, month, days }) => {
      const grid = monthGrid(year, month)
      const isoDays = grid.rows
        .flatMap((row) => row.days)
        .filter((day): day is string => day !== null)
      const expected = Array.from(
        { length: days },
        (_, i) =>
          `${year}-${String(month).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`
      )

      expect(isoDays).toEqual(expected)
      expect(new Set(isoDays).size).toBe(days)
      expect(grid.rows.every((row) => row.days.length === 7)).toBe(true)
    }
  )

  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-03-08")).toBe("2026-03-02")
    expect(mondayOf("2026-11-01")).toBe("2026-10-26")
  })

  it("writes an exclusive all-day DTEND on the following day", () => {
    const stamp = parseUtcDate("2026-01-01")
    const spring = createIcs(
      [
        {
          uid: "spring@ntumods.com",
          summary: "Spring",
          start: parseUtcDate("2026-03-02"),
          end: parseUtcDate("2026-03-07"),
          allDay: true
        }
      ],
      { stamp }
    )
    const fall = createIcs(
      [
        {
          uid: "fall@ntumods.com",
          summary: "Fall",
          start: parseUtcDate("2026-10-26"),
          end: parseUtcDate("2026-10-31"),
          allDay: true
        }
      ],
      { stamp }
    )

    expect(spring).toContain("DTEND;VALUE=DATE:20260308\r\n")
    expect(fall).toContain("DTEND;VALUE=DATE:20261101\r\n")
  })
})

describe("sitemap academic-year cutoffs", () => {
  it("switches academic year at SGT midnight on 1 August", () => {
    const before = new Date("2026-07-31T15:59:59Z")
    expect(currentAYStart(before)).toBe(2025)
    expect(versionedYearCutoff(before)).toBe(2024)
    expect(moduleYearCutoff(before)).toBe(2023)

    const after = new Date("2026-07-31T16:00:00Z")
    expect(currentAYStart(after)).toBe(2026)
    expect(versionedYearCutoff(after)).toBe(2025)
    expect(moduleYearCutoff(after)).toBe(2024)
  })
})

describe("moduleLastmod", () => {
  it("dates past modules no earlier than the 404 fix", () => {
    expect(moduleLastmod("2024")).toBe("2026-10-12")
    expect(moduleLastmod("2024", "2026-06-18T10:00:00+08:00")).toBe(
      "2026-10-12"
    )
    expect(moduleLastmod("2024", "2026-12-01T10:00:00+08:00")).toBe(
      "2026-12-01T10:00:00+08:00"
    )
  })

  it("uses only the data date for modules offered since", () => {
    expect(moduleLastmod("2026")).toBeUndefined()
    expect(moduleLastmod("2026", "2026-12-24T10:00:00+08:00")).toBe(
      "2026-12-24T10:00:00+08:00"
    )
  })
})

describe("markdownFrontmatter", () => {
  it("writes last_updated in the Singapore date", () => {
    const frontmatter = markdownFrontmatter({
      title: "Test",
      description: "Test description",
      url: "/test",
      lastUpdated: "2026-12-16T00:30:00+08:00"
    })

    expect(frontmatter).toContain('last_updated: "2026-12-16"')
  })
})

describe("isStale", () => {
  it("compares the appearance release boundary at Singapore midnight", () => {
    expect(isStale("2026-11-17T15:59:59.999Z")).toBe(true)
    expect(isStale("2026-11-17T16:00:00.000Z")).toBe(false)
    expect(isStale("2026-11-17T16:30:00.000Z")).toBe(false)
  })

  it("treats missing or unparseable stamps as stale", () => {
    expect(isStale(null)).toBe(true)
    expect(isStale("not-a-date")).toBe(true)
  })
})

describe("countReleasesInLast12Months", () => {
  const releases = [
    { date: "28 Feb 2027" },
    { date: "1 Mar 2027" },
    { date: "29 Feb 2028" }
  ]

  it("uses an exact calendar year across leap day", () => {
    expect(
      countReleasesInLast12Months(releases, new Date("2028-02-29T04:00:00Z"))
    ).toBe(2)
  })

  it("moves the window at Singapore midnight", () => {
    expect(
      countReleasesInLast12Months(releases, new Date("2028-02-29T15:59:59Z"))
    ).toBe(2)
    expect(
      countReleasesInLast12Months(releases, new Date("2028-02-29T16:00:00Z"))
    ).toBe(1)
  })
})

describe("ntuVacancyPageOpen", () => {
  it.each(["2026-03-08", "2026-11-01"])(
    "uses 9am-10pm Singapore time on %s",
    (date) => {
      expect(ntuVacancyPageOpen(Date.parse(`${date}T00:59:00Z`))).toBe(false)
      expect(ntuVacancyPageOpen(Date.parse(`${date}T01:00:00Z`))).toBe(true)
      expect(ntuVacancyPageOpen(Date.parse(`${date}T13:59:00Z`))).toBe(true)
      expect(ntuVacancyPageOpen(Date.parse(`${date}T14:00:00Z`))).toBe(false)
    }
  )
})

describe("vacancyModeFor", () => {
  // Week 1 Monday -> registration opens 26 Jan 2026, add/drop ends 23 Mar
  // 2026, exams start 16 Nov 2026.
  const SAMPLE_SEM = {
    teachingWeeks: { "1": "2026-03-09" },
    revisionAndExams: { start: "2026-11-16", end: "2026-12-04" }
  }

  it.each([
    ["2026-01-25T15:59:59Z", "off"],
    ["2026-01-25T16:00:00Z", "registration"],
    ["2026-03-08T04:00:00Z", "registration"],
    ["2026-03-08T10:00:00Z", "registration"],
    ["2026-03-22T15:59:59Z", "registration"],
    ["2026-03-22T16:00:00Z", "term"],
    ["2026-11-01T04:00:00Z", "term"],
    ["2026-11-01T09:00:00Z", "term"],
    ["2026-11-15T15:59:59Z", "term"],
    ["2026-11-15T16:00:00Z", "off"]
  ] as const)("%s is %s", (iso, mode) => {
    expect(vacancyModeFor(Date.parse(iso), SAMPLE_SEM)).toBe(mode)
  })
})

describe("formatUpdatedRelative", () => {
  it("counts calendar days accurately", () => {
    expect(formatUpdatedRelative("2026-03-07", "2026-03-09")).toBe(
      "Updated 2 days ago"
    )
    expect(formatUpdatedRelative("2026-03-08", "2026-03-09")).toBe(
      "Updated yesterday"
    )
    expect(formatUpdatedRelative("2026-10-31", "2026-11-02")).toBe(
      "Updated 2 days ago"
    )
    expect(formatUpdatedRelative("2026-11-01", "2026-11-02")).toBe(
      "Updated yesterday"
    )
    expect(formatUpdatedRelative("2026-11-02", "2026-11-02")).toBe(
      "Updated today"
    )
  })
})

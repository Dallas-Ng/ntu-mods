import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import {
  hashCode,
  inSlice,
  NTU_VACANCY_HOURS,
  ntuVacancyPageOpen,
  vacancyModeFor
} from "@/lib/vacancy/schedule"

// AY2026 Semester 2: week 1 starts 2027-01-11, exams from 2027-04-19.
const S2 = {
  teachingWeeks: { "1": "2027-01-11" },
  revisionAndExams: { start: "2027-04-19", end: "2027-05-07" }
}
const at = (iso: string) => Date.parse(`${iso}+08:00`)

describe("ntuVacancyPageOpen", () => {
  it.each([
    ["2026-12-04T08:59:00", false],
    ["2026-12-04T09:00:00", true],
    ["2026-12-04T21:59:00", true],
    ["2026-12-04T22:00:00", false],
    ["2026-12-05T00:15:00", false]
  ])("%s is %s", (time, open) => {
    expect(ntuVacancyPageOpen(at(time))).toBe(open)
  })
})

describe("vacancyModeFor", () => {
  it.each([
    ["2026-11-29T23:59:00", "off"],
    ["2026-11-30T00:00:00", "registration"],
    ["2027-01-24T23:59:00", "registration"],
    ["2027-01-25T00:00:00", "term"],
    ["2027-04-18T23:59:00", "term"],
    ["2027-04-19T00:00:00", "off"]
  ])("%s is %s", (time, mode) => {
    expect(vacancyModeFor(at(time), S2)).toBe(mode)
  })

  it("reads hourly when the semester has no published calendar", () => {
    expect(vacancyModeFor(at("2027-01-01T00:00:00"), undefined)).toBe("term")
  })
})

describe("inSlice", () => {
  it("puts every course in exactly one minute of the cycle", () => {
    const codes = Array.from({ length: 1000 }, (_, i) => `XX${1000 + i}`)
    const start = at("2026-12-04T10:00:00")
    const seen = new Map<string, number>()
    for (let m = 0; m < 10; m++)
      for (const code of codes)
        if (inSlice(code, start + m * 60_000, 10))
          seen.set(code, (seen.get(code) ?? 0) + 1)
    expect(seen.size).toBe(codes.length)
    expect([...seen.values()].every((n) => n === 1)).toBe(true)
  })

  it("spreads courses evenly", () => {
    const counts = Array.from({ length: 10 }, () => 0)
    for (let i = 0; i < 1150; i++) counts[hashCode(`SC${1000 + i}`) % 10]++
    expect(Math.max(...counts)).toBeLessThan(150)
    expect(Math.min(...counts)).toBeGreaterThan(80)
  })
})

describe("the cron trigger", () => {
  it("fires only while NTU's vacancy page is open", () => {
    const config = readFileSync(
      new URL("../../../wrangler.jsonc", import.meta.url),
      "utf8"
    )
    const [, from, to] = /"crons": \["\* (\d+)-(\d+) \* \* \*"\]/.exec(config)!
    // The cron is in UTC; Singapore is UTC+8.
    expect(Number(from) + 8).toBe(NTU_VACANCY_HOURS.open)
    expect(Number(to) + 8 + 1).toBe(NTU_VACANCY_HOURS.close)
  })
})

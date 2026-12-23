import { describe, expect, it } from "vitest"

import { examPeriod } from "../../scripts/og/exam-period"

const days = (dates: string[]) =>
  examPeriod(dates).map((week) => week.map((d) => d.exams))

describe("the /exams card's exam period", () => {
  it("counts exams in whole weeks, Monday to Friday", () => {
    expect(days(["30 April 2027", "3 May 2027", "3 May 2027"])).toEqual([
      [0, 0, 0, 0, 1],
      [2, 0, 0, 0, 0]
    ])
  })

  it("adds Saturday only when an exam is on one", () => {
    expect(days(["28 November 2026"])).toEqual([[0, 0, 0, 0, 0, 1]])
  })

  it("leaves out unreadable dates and an exam far from the rest", () => {
    const usual = ["26 April 2027", "27 April 2027", "4 May 2027"]
    expect(examPeriod([...usual, "TBA", "2 August 2027"])).toEqual(
      examPeriod(usual)
    )
    expect(examPeriod(["TBA"])).toEqual([])
  })
})

import { describe, expect, it } from "vitest"

import {
  LOW_PLACES,
  updatedLabel,
  VACANCY_TONE_DOT_CLASS,
  vacancyDescription,
  vacancyLabel,
  vacancyTone
} from "@/lib/vacancy/format"

const MIN = 60_000

describe("updatedLabel", () => {
  it.each([
    [0, "Updated just now"],
    [4 * MIN, "Updated 4 min ago"],
    [59 * MIN, "Updated 59 min ago"],
    [2 * 60 * MIN, "Updated 2 hr ago"],
    [24 * 60 * MIN, "Updated 1 day ago"],
    [3 * 24 * 60 * MIN, "Updated 3 days ago"]
  ])("%i ms ago reads %s", (age, label) => {
    expect(updatedLabel(1_000_000_000_000, 1_000_000_000_000 + age)).toBe(label)
  })
})

describe("vacancyLabel", () => {
  it("says how many are left, or Full", () => {
    expect(vacancyLabel([22, 0])).toBe("22 left")
    expect(vacancyLabel([0, 5])).toBe("Full")
  })
})

describe("vacancyTone", () => {
  it("is full at 0, low up to the threshold, ok above it", () => {
    expect(vacancyTone([0, 0])).toBe("full")
    expect(vacancyTone([1, 0])).toBe("low")
    expect(vacancyTone([LOW_PLACES, 0])).toBe("low")
    expect(vacancyTone([LOW_PLACES + 1, 0])).toBe("ok")
  })
})

describe("vacancyDescription", () => {
  it("explains plenty, almost full, one place and full", () => {
    expect(vacancyDescription([28, 0])).toBe("28 places left: plenty of places")
    expect(vacancyDescription([4, 0])).toBe(
      "4 places left: almost full (5 or fewer)"
    )
    expect(vacancyDescription([1, 0])).toBe(
      "1 place left: almost full (5 or fewer)"
    )
    expect(vacancyDescription([0, 12])).toBe(
      "Full: no places left (12 waiting)"
    )
    expect(vacancyDescription([0, 0])).toBe("Full: no places left")
  })
})

describe("VACANCY_TONE_DOT_CLASS", () => {
  it("has a fill for every tone", () => {
    expect(VACANCY_TONE_DOT_CLASS.full).toBe("bg-destructive")
    expect(VACANCY_TONE_DOT_CLASS.low).toBe("bg-warning")
    expect(VACANCY_TONE_DOT_CLASS.ok).toBe("bg-success")
  })
})

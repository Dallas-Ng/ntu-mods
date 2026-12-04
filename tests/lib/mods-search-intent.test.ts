import { describe, expect, it } from "vitest"

import { parseSearchIntent } from "@/lib/search-intent"
import {
  describeIntent,
  removeIntentPhrase
} from "@/components/mods/mods-search-intent"

describe("describeIntent", () => {
  it("reads the worked example as a sentence", () => {
    const intent = parseSearchIntent("easy bde with no exam on friday")
    expect(describeIntent(intent)).toBe(
      "Showing BDEs with no exam in the timetable and no Friday classes."
    )
  })

  it("names AU, labels and topics", () => {
    expect(describeIntent(parseSearchIntent("3 au no prerequisites"))).toBe(
      "Showing modules with no prerequisites and 3 AU."
    )
    expect(describeIntent(parseSearchIntent("languages"))).toBe(
      "Showing languages modules."
    )
  })
})

describe("removeIntentPhrase", () => {
  it("removes only the phrase behind a chip", () => {
    expect(removeIntentPhrase("easy bde with no exam on friday", "bde")).toBe(
      "easy with no exam on friday"
    )
    expect(
      removeIntentPhrase("easy bde with no exam on friday", "noExam")
    ).toBe("easy bde with on friday")
    expect(
      removeIntentPhrase("easy bde with no exam on friday", "notOnFriday")
    ).toBe("easy bde with no exam")
  })

  it("uses the longest phrase first", () => {
    expect(removeIntentPhrase("no exams", "noExam")).toBe("")
    expect(removeIntentPhrase("not on friday", "notOnFriday")).toBe("")
  })

  it("leaves the term alone when the chip's phrase is not there", () => {
    expect(removeIntentPhrase("python", "bde")).toBe("python")
    expect(removeIntentPhrase("python", "unknown")).toBe("python")
  })
})

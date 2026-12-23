import { describe, expect, it } from "vitest"

import { prerequisiteLabel } from "@/lib/og/cards"

describe("prerequisites on a module's social card", () => {
  it.each([
    [[], "None listed"],
    [["SC1003", "SC1001", "SC1003"], "SC1003, SC1001"],
    [["HE204A (Min Grade :A)"], "HE204A"],
    [["AAE18A"], "AAE18A"],
    [["Year 3 standing AB1501"], "Year 3 standing, AB1501"],
    [["Year 4 standing"], "Year 4 standing"],
    // A long note is about who may register, so only its code is kept.
    [["Only opened to NBS students. GC0001(Corequisite)"], "GC0001"],
    [["Pre-requisite", "MH1810 applicable to AY2017 intake onwards"], "MH1810"],
    [["This course is conducted in Chinese"], "See the module page"],
    // The code ends a sentence that is not asking for it.
    [
      ["NGL students are barred from this one. They take AL1601"],
      "See the module page"
    ]
  ])("%j reads %s", (prerequisites, label) => {
    expect(prerequisiteLabel(prerequisites, 4)).toBe(label)
  })

  it("never lists the module itself, and counts what is left out", () => {
    expect(prerequisiteLabel(["Read with AB1088", "AB1202"], 4, "AB1088")).toBe(
      "AB1202"
    )
    expect(prerequisiteLabel(["SC1001", "SC1002", "SC1003"], 2)).toBe(
      "SC1001, SC1002 +1 more"
    )
  })
})

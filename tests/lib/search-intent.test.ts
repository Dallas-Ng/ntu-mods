import { describe, expect, it } from "vitest"

import { parseSearchIntent } from "@/lib/search-intent"

describe("parseSearchIntent", () => {
  it("parses the worked example into filters and an unmeasurable note", () => {
    const intent = parseSearchIntent("easy bde with no exam on friday")

    expect(intent.moduleType).toBe("GLOAD")
    expect(intent.moduleLabels).toEqual(["noExam"])
    expect(intent.excludeDays).toEqual([5])
    expect(intent.unmeasurable).toEqual(["easy"])
    expect(intent.text).toBe("")
    expect(intent.chips.map((chip) => chip.label)).toEqual([
      "BDE",
      "No exam in timetable",
      "Not on Friday"
    ])
  })

  it("recognises BDE and broadening", () => {
    expect(parseSearchIntent("bde").moduleType).toBe("GLOAD")
    expect(parseSearchIntent("bdes").moduleType).toBe("GLOAD")
    expect(parseSearchIntent("broadening").moduleType).toBe("GLOAD")
    expect(parseSearchIntent("bde").text).toBe("")
  })

  it("recognises the no-exam and no-prerequisite phrases", () => {
    for (const query of [
      "no exam",
      "no exams",
      "without exam",
      "exam free",
      "no finals"
    ]) {
      expect(parseSearchIntent(query).moduleLabels).toEqual(["noExam"])
    }
    for (const query of [
      "no prereq",
      "no prereqs",
      "no prerequisite",
      "no prerequisites"
    ]) {
      expect(parseSearchIntent(query).moduleLabels).toEqual(["noPrerequisites"])
    }
  })

  it("recognises pass/fail", () => {
    expect(parseSearchIntent("pass/fail").moduleLabels).toEqual(["passFail"])
    expect(parseSearchIntent("pass fail").moduleLabels).toEqual(["passFail"])
    expect(parseSearchIntent("pass/fail").chips[0].label).toBe("Pass/Fail")
  })

  it("recognises every weekday phrase and short form", () => {
    expect(parseSearchIntent("no friday").excludeDays).toEqual([5])
    expect(parseSearchIntent("not on monday").excludeDays).toEqual([1])
    expect(parseSearchIntent("friday free").excludeDays).toEqual([5])
    expect(parseSearchIntent("free sun").excludeDays).toEqual([7])
    expect(parseSearchIntent("no tues").excludeDays).toEqual([2])
    expect(parseSearchIntent("no wed").excludeDays).toEqual([3])
    expect(parseSearchIntent("no thurs").excludeDays).toEqual([4])
    expect(parseSearchIntent("no sat").excludeDays).toEqual([6])
  })

  it("parses AU with and without a space", () => {
    expect(parseSearchIntent("3 au").au).toBe(3)
    expect(parseSearchIntent("4au").au).toBe(4)
    expect(parseSearchIntent("3 au").chips[0].label).toBe("3 AU")
  })

  it("maps language and sport words to topics and chips", () => {
    const languages = parseSearchIntent("language")
    expect(languages.topic).toBe("languages")
    expect(languages.chips[0].label).toBe("Languages")
    expect(languages.text).toBe("")

    const sports = parseSearchIntent("sports")
    expect(sports.topic).toBe("sports")
    expect(sports.chips[0].label).toBe("Sports")
  })

  it("collects unmeasurable words and removes them from the text", () => {
    const intent = parseSearchIntent("low effort fun modules")
    expect(intent.unmeasurable).toEqual(["low effort", "fun"])
    expect(intent.text).toBe("")
  })

  it("keeps stopwords when nothing else was parsed", () => {
    expect(parseSearchIntent("modules and mods").text).toBe("modules and mods")
  })

  it("leaves plain topic words in the text", () => {
    expect(parseSearchIntent("film").text).toBe("film")
    expect(parseSearchIntent("korean film").text).toBe("korean film")
    expect(parseSearchIntent("ai").text).toBe("ai")
  })

  it("keeps unmatched keywords and drops stopwords only when something was parsed", () => {
    const intent = parseSearchIntent("korean bde with no exam")
    expect(intent.text).toBe("korean")
    expect(intent.moduleType).toBe("GLOAD")
    expect(intent.moduleLabels).toEqual(["noExam"])
  })

  it("orders chips consistently", () => {
    const intent = parseSearchIntent(
      "bde no exam no prereq pass/fail no friday 3 au languages"
    )
    expect(intent.chips.map((chip) => chip.id)).toEqual([
      "bde",
      "noExam",
      "noPrerequisites",
      "passFail",
      "notOnFriday",
      "au3",
      "topic-languages"
    ])
  })
})

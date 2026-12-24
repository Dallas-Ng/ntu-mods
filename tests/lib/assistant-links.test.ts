import { describe, expect, it } from "vitest"

import {
  chatgptPromptUrl,
  claudePromptUrl,
  withFallback
} from "@/lib/assistant-links"

const sentText = (url: string) => new URL(url).searchParams.get("q")

describe("assistant prompt links", () => {
  it("opens a new chat on each site", () => {
    expect(claudePromptUrl("Hi")).toBe("https://claude.ai/new?q=Hi")
    expect(chatgptPromptUrl("Hi")).toBe("https://chatgpt.com/?q=Hi")
  })

  it("keeps characters that mean something in a URL", () => {
    const prompt = "R&D + 50% #1? Yes"
    expect(sentText(claudePromptUrl(prompt))).toBe(prompt)
    expect(sentText(chatgptPromptUrl(prompt))).toBe(prompt)
  })

  it("names an exact page to read without the connector", () => {
    const source = "/api/programme-au?category=single-major&limit=100"
    const prompt = withFallback("Compare them.", source)
    expect(prompt).toContain(`read https://ntumods.com${source} instead`)
    // The page's own ? and & must not end the q parameter early.
    expect(sentText(claudePromptUrl(prompt))).toBe(prompt)
    expect(sentText(chatgptPromptUrl(prompt))).toBe(prompt)
  })

  it("puts the hint between the page and the warning not to guess", () => {
    expect(withFallback("Hi.", "/topics.md", "Open my topic.")).toBe(
      "Hi.\n\nIf you do not have the NTUMods tools, read https://ntumods.com/topics.md instead. Open my topic. If you cannot open a page, tell me and do not guess."
    )
  })

  it("asks for nothing when there is nothing to fill in", () => {
    const prompt = "Use NTUMods to tell me about SC2002."
    expect(sentText(claudePromptUrl(prompt))).toBe(prompt)
    expect(sentText(chatgptPromptUrl(prompt))).toBe(prompt)
  })

  it("asks for the real details when the prompt has blanks", () => {
    const prompt = "My CGPA is [3.80]."
    for (const url of [claudePromptUrl(prompt), chatgptPromptUrl(prompt)]) {
      expect(sentText(url)).toContain(prompt)
      expect(sentText(url)).toContain("ask me for it first")
    }
  })
})

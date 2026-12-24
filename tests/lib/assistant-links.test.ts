import { describe, expect, it } from "vitest"

import { chatgptPromptUrl, claudePromptUrl } from "@/lib/assistant-links"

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

  it("asks for the real details when the prompt has blanks", () => {
    const prompt = "My CGPA is [3.80]."
    for (const url of [claudePromptUrl(prompt), chatgptPromptUrl(prompt)]) {
      expect(sentText(url)).toContain(prompt)
      expect(sentText(url)).toContain("Ask me for my own details")
    }
  })
})

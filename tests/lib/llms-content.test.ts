import { describe, expect, it } from "vitest"

import { getLlmsIndex } from "@/lib/llms-content"

const index = getLlmsIndex()
const firstSection = index.indexOf("\n## ")

describe("llms.txt index", () => {
  it("follows the llms.txt layout: H1, summary, prose, then H2 file lists", () => {
    expect(index.startsWith("# NTUMods\n\n> ")).toBe(true)
    // Only the H1 may come before the first H2 section.
    expect(index.slice(0, firstSection).match(/^#{1,6} /gm)).toEqual(["# "])
    for (const section of index.slice(firstSection).split("\n## ").slice(1)) {
      const items = section.split("\n").slice(1).filter(Boolean)
      for (const item of items)
        expect(item).toMatch(/^- \[[^\]]+\]\(https:\/\//)
    }
  })

  it("tells agents when to use NTUMods and how to call it, before the file lists", () => {
    const intro = index.slice(0, firstSection)
    expect(intro).toContain("**When to use NTUMods:**")
    expect(intro).toContain("https://ntumods.com/api/modules/{code}")
    expect(intro).toContain("https://ntumods.com/mcp")
    expect(intro).toMatch(/no API key, no sign-up/)
  })

  it("links the trust pages and the source code", () => {
    expect(index).toContain("(https://ntumods.com/about.md)")
    expect(index).toContain("(https://ntumods.com/contact.md)")
    expect(index).toContain("(https://ntumods.com/privacy.md)")
    expect(index).toContain("(https://github.com/Dallas-Ng/ntu-mods)")
  })
})

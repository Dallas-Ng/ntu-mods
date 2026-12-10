import { expect, it } from "vitest"

import { getLlmsIndex } from "@/lib/llms-content"

it("llms.txt says when to use NTUMods in prose before the first H2 list", () => {
  const index = getLlmsIndex()
  const intro = index.slice(0, index.indexOf("\n## "))
  // llms.txt allows only the H1 before the first H2 section.
  expect(intro.match(/^#+ /gm)).toEqual(["# "])
  expect(intro).toContain("**When to use NTUMods:**")
  expect(intro).toContain("https://ntumods.com/mcp")
  expect(index).toContain("(https://ntumods.com/about.md)")
  expect(index).toContain("(https://ntumods.com/contact.md)")
})

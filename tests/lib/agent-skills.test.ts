import { readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { skillFrontmatter } from "@/lib/agent-skills"

const ROOT = "public/.well-known/agent-skills"

describe("skillFrontmatter", () => {
  it("reads name and description", () => {
    expect(
      skillFrontmatter(
        "---\nname: a-b\ndescription: Does x. Use when y.\n---\n# A"
      )
    ).toEqual({ name: "a-b", description: "Does x. Use when y." })
  })

  it("rejects a file without frontmatter or a required field", () => {
    expect(() => skillFrontmatter("# No frontmatter")).toThrow(/frontmatter/)
    expect(() => skillFrontmatter("---\nname: a\n---\n")).toThrow(/description/)
  })
})

describe("published skills", () => {
  for (const dir of readdirSync(ROOT)) {
    const markdown = readFileSync(`${ROOT}/${dir}/SKILL.md`, "utf8")
    const { name, description } = skillFrontmatter(markdown)

    it(`${dir} follows the Agent Skills naming rules`, () => {
      // https://agentskills.io/specification: the name matches the directory,
      // is lowercase with single hyphens, and is at most 64 characters.
      expect(name).toBe(dir)
      expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(name.length).toBeLessThanOrEqual(64)
      expect(description.length).toBeLessThanOrEqual(1024)
    })

    it(`${dir} says when to use it`, () => {
      expect(description).toMatch(/\bUse when\b/)
      expect(markdown).toMatch(/^## When to use this skill$/m)
    })
  }
})

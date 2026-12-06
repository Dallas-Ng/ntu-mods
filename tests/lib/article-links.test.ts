import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const DIR = path.join(process.cwd(), "content/articles")
const SLUGS = readdirSync(DIR)
  .filter((file) => file.endsWith(".md") && !file.startsWith("_"))
  .map((file) => file.slice(0, -3))

const read = (slug: string) =>
  readFileSync(path.join(DIR, `${slug}.md`), "utf8")

const frontmatter = (text: string) => text.split(/\n---\n/, 1)[0]

describe("articles", () => {
  it("lists related articles that exist", () => {
    for (const slug of SLUGS) {
      const line = frontmatter(read(slug)).match(/^related: (\[.*\])$/m)
      if (!line) continue
      const related: string[] = JSON.parse(line[1])
      for (const other of related) {
        expect(other, `${slug} relates to itself`).not.toBe(slug)
        expect(
          existsSync(path.join(DIR, `${other}.md`)),
          `${slug} relates to missing ${other}`
        ).toBe(true)
      }
    }
  })

  it("links only to articles that exist", () => {
    for (const slug of SLUGS) {
      for (const [, target] of read(slug).matchAll(
        /\]\(\/articles\/([a-z0-9-]+)\/?(?:#[^)]*)?\)/g
      )) {
        expect(
          existsSync(path.join(DIR, `${target}.md`)) ||
            /^(bde|common-core|general|module-planning|stars|timetable-planning)$/.test(
              target
            ),
          `${slug} links /articles/${target}`
        ).toBe(true)
      }
    }
  })

  it("uses no em dashes", () => {
    for (const slug of SLUGS) {
      expect(read(slug).includes("—"), slug).toBe(false)
    }
  })
})

import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { drawArticleThumb, THUMB_CATEGORIES } from "@/lib/article-thumb"

const ARTICLES_DIR = path.resolve(__dirname, "../../content/articles")

const field = (source: string, name: string) =>
  source.match(new RegExp(`^${name}: *"(.*?)"`, "m"))?.[1] ?? ""

const articles = readdirSync(ARTICLES_DIR)
  .filter((file) => file.endsWith(".md") && !file.startsWith("_"))
  .map((file) => {
    const source = readFileSync(path.join(ARTICLES_DIR, file), "utf8")
    return {
      slug: file.slice(0, -3),
      category: field(source, "category")
    }
  })

describe("drawArticleThumb", () => {
  it("draws the same picture for the same article", () => {
    for (const article of articles)
      expect(drawArticleThumb(article)).toEqual(drawArticleThumb(article))
  })

  it("draws a different picture for every published article", () => {
    const pictures = articles.map((a) => drawArticleThumb(a))
    expect(new Set(pictures).size).toBe(articles.length)
  })

  // Slugs that more than one pattern matches, so the order of PICTURES decides.
  it.each([
    ["ntu-exam-timetable-seating-past-papers", 'd="M20 6 9 17l-5-5"'],
    ["ntu-exam-schedule-ay2026", 'points="12 6 12 12 16 14"'],
    ["ntu-fgo-optimiser-guide", ">B+<"],
    ["ntu-fgo-su-option-guide", ">C<"],
    ["custom-courses-timetable-ntu", ">GYM<"],
    ["ntu-timetable-planner-redesign", 'class="walk"'],
    ["ntu-timetable-planner-guide", ">SEM<"]
  ])("draws the right picture for %s", (slug, mark) => {
    expect(drawArticleThumb({ slug, category: "General" })).toContain(mark)
  })

  it("has a preview for every category in use", () => {
    const used = new Set(articles.map((a) => a.category))
    expect(THUMB_CATEGORIES).toEqual(expect.arrayContaining([...used]))
  })

  it("draws a new category like General", () => {
    expect(drawArticleThumb({ slug: "new", category: "constructor" })).toBe(
      drawArticleThumb({ slug: "new", category: "General" })
    )
  })

  it.each(THUMB_CATEGORIES)("draws valid markup for %s", (category) => {
    const markup = drawArticleThumb({ slug: "x", category })
    expect(markup).not.toMatch(/NaN|undefined|Infinity/)
  })
})

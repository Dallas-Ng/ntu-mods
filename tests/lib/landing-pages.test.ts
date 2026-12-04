import { existsSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import {
  LANDING_PAGES,
  getChildPages,
  getLandingPage,
  getPagesUnder
} from "@/config/landing-pages"
import { MODULE_LABELS } from "@/lib/module-labels"
import { getTopic } from "@/lib/module-topics"

const REQUIRED_PATHS = [
  "/bde",
  "/bde/languages",
  "/bde/sports",
  "/bde/no-exam",
  "/topics",
  "/topics/ai",
  "/topics/sustainability",
  "/topics/film",
  "/topics/finance",
  "/topics/marketing",
  "/topics/psychology",
  "/topics/music",
  "/topics/history",
  "/topics/art-and-design",
  "/topics/photography",
  "/topics/data-science",
  "/topics/cybersecurity",
  "/topics/robotics",
  "/topics/philosophy",
  "/topics/entrepreneurship"
]

const ARTICLE_LINK_RE = /^\/articles\/([a-z0-9-]+)$/

describe("landing page config", () => {
  it("defines exactly the twenty planned pages", () => {
    expect(LANDING_PAGES.map((page) => page.path)).toEqual(REQUIRED_PATHS)
  })

  it("finds every page by path and nothing else", () => {
    for (const path of REQUIRED_PATHS) {
      expect(getLandingPage(path)?.path, path).toBe(path)
    }
    expect(getLandingPage("/bde/missing")).toBeUndefined()
  })

  it("has a unique title, meta title and meta description per page", () => {
    const titles = LANDING_PAGES.map((page) => page.title)
    const metaTitles = LANDING_PAGES.map((page) => page.metaTitle)
    const descriptions = LANDING_PAGES.map((page) => page.metaDescription)

    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(metaTitles).size).toBe(metaTitles.length)
    expect(new Set(descriptions).size).toBe(descriptions.length)
  })

  it("has one or two intro paragraphs and the right number of questions", () => {
    for (const page of LANDING_PAGES) {
      expect(page.intro.length, page.path).toBeGreaterThanOrEqual(1)
      expect(page.intro.length, page.path).toBeLessThanOrEqual(2)

      // Topic pages answer the subject in the introduction instead of a FAQ.
      if (page.path.startsWith("/topics")) {
        expect(page.faqs.length, page.path).toBe(0)
        continue
      }

      expect(page.faqs.length, page.path).toBeGreaterThanOrEqual(2)
      expect(page.faqs.length, page.path).toBeLessThanOrEqual(4)
    }
  })

  it("describes topic modules without explaining how the list was made", () => {
    for (const page of LANDING_PAGES.filter((candidate) =>
      candidate.path.startsWith("/topics")
    )) {
      const copy = [page.metaDescription, page.summary, ...page.intro].join(" ")
      expect(copy, page.path).not.toMatch(
        /rule|review|keyword|classification|hand/i
      )
    }
  })

  it("makes /topics a hub of its child pages", () => {
    expect(getLandingPage("/topics")?.hub).toBe(true)
    expect(getChildPages("/topics").length).toBeGreaterThanOrEqual(3)
    expect(getLandingPage("/bde")?.hub).toBeUndefined()
  })

  it("uses no em dash in visible copy", () => {
    for (const page of LANDING_PAGES) {
      const copy = [
        page.title,
        page.metaTitle,
        page.metaDescription,
        ...page.intro,
        ...page.faqs.flatMap((faq) => [faq.question, faq.answer])
      ].join(" ")
      expect(copy, page.path).not.toMatch(/[—–]/)
    }
  })

  it("points every article link at a real article", () => {
    for (const page of LANDING_PAGES) {
      expect(page.related.length, page.path).toBeGreaterThan(0)
      for (const link of page.related) {
        const match = ARTICLE_LINK_RE.exec(link.href)
        if (!match) continue
        const file = path.join(
          process.cwd(),
          "content/articles",
          `${match[1]}.md`
        )
        expect(existsSync(file), `${page.path} links ${link.href}`).toBe(true)
      }
    }
  })

  it("uses topics and labels that exist", () => {
    for (const page of LANDING_PAGES) {
      const selector = page.selector
      if (selector.kind === "topic" || selector.kind === "bde-topic") {
        expect(getTopic(selector.topic), page.path).toBeDefined()
      }
      if (selector.kind === "bde-label") {
        expect(
          MODULE_LABELS.some((label) => label.id === selector.label),
          page.path
        ).toBe(true)
      }
    }
  })

  it("keeps the BDE sub-pages under /bde", () => {
    expect(getChildPages("/bde").map((page) => page.path)).toEqual([
      "/bde/languages",
      "/bde/sports",
      "/bde/no-exam"
    ])
    for (const page of getChildPages("/bde")) {
      expect(page.parentPath).toBe("/bde")
      expect(page.cardCta, page.path).toBeTruthy()
      expect(page.summary, page.path).toBeTruthy()
    }
    expect(getPagesUnder("/topics").map((page) => page.path)).toEqual([
      "/topics/ai",
      "/topics/sustainability",
      "/topics/film",
      "/topics/finance",
      "/topics/marketing",
      "/topics/psychology",
      "/topics/music",
      "/topics/history",
      "/topics/art-and-design",
      "/topics/photography",
      "/topics/data-science",
      "/topics/cybersecurity",
      "/topics/robotics",
      "/topics/philosophy",
      "/topics/entrepreneurship"
    ])
  })
})

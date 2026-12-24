import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

import { articleImageUrl, cardTitle } from "@/lib/og/article-image"
import { drawArticleThumb } from "@/lib/article-thumb"
import { readArticles, thumbStyles } from "../../scripts/og/article-cards"

const articles = readArticles()

describe("article social cards", () => {
  it("reads every article, newest first", () => {
    expect(articles.length).toBeGreaterThan(40)
    const dates = articles.map(({ date }) => date)
    expect(dates).toEqual([...dates].sort().reverse())
  })

  // A longer one wraps, which pushes the picture off the card: add a shortTitle.
  it.each(articles.map((a) => [a.slug, cardTitle(a)]))(
    "has a title that fits on one line for %s",
    (_, title) => {
      expect(title.length).toBeGreaterThan(0)
      expect(title.length).toBeLessThanOrEqual(26)
    }
  )

  it("points an article at the file the build writes", () => {
    expect(articleImageUrl(articles[0])).toMatch(
      new RegExp(`/og/articles-${articles[0].slug}\\.png\\?v=[a-z0-9]{1,7}$`)
    )
  })

  it("gives an article a new URL only when its card changes", () => {
    const [article] = articles
    const url = articleImageUrl(article)
    expect(articleImageUrl({ ...article })).toBe(url)
    expect(articleImageUrl({ ...article, shortTitle: "New" })).not.toBe(url)
  })

  it("writes every colour into the thumbnail styles, in the dark theme", () => {
    const css = thumbStyles(
      readFileSync("src/styles/article-thumb.css", "utf8"),
      readFileSync("src/styles/globals.css", "utf8")
    )
    expect(css).not.toMatch(/var\(|hsl|:is\(|\.article-thumb|undefined/)
    expect(css).toContain(".t-primary .fg { fill: rgba(59, 130, 246, 1); }")
    expect(css).toContain(".t-lec .bg { fill: rgba(101, 230, 217, 0.2); }")
    // A tone without colours would be drawn black.
    const tones = new Set(
      articles.flatMap(
        (a) => drawArticleThumb(a).match(/(?<=class=")t-[a-z]+/g) ?? []
      )
    )
    for (const tone of tones) expect(css).toContain(`.${tone} .fg`)
  })
})

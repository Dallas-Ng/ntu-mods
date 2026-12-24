/**
 * The social cards of /articles and of each article: its title over the
 * thumbnail the site draws for it (src/lib/article-thumb.ts), in the dark
 * theme.
 */

import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { Resvg } from "@resvg/resvg-wasm"

import {
  drawArticleThumb,
  THUMB_HEIGHT,
  THUMB_WIDTH,
  type ArticleThumbInput
} from "@/lib/article-thumb"
import {
  ARTICLES_CARD_COUNT,
  cardTitle,
  type CardArticle
} from "@/lib/og/article-image"
import { el, PAPER } from "@/lib/og/cards"
import { getReadingTime } from "@/lib/server/articles"

import { bold, card, GAP, HEIGHT, panel, WIDTH } from "./docs-designs"

const ROOT = fileURLToPath(new URL("../..", import.meta.url))
const ARTICLES = path.join(ROOT, "content/articles")
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8")

/** Every published article, newest first, as the site lists them. */
export const readArticles = (): (CardArticle & { date: string })[] =>
  readdirSync(ARTICLES)
    .filter((file) => file.endsWith(".md") && !file.startsWith("_"))
    .sort()
    .map((file) => {
      const source = readFileSync(path.join(ARTICLES, file), "utf8")
      const [, frontmatter, body] =
        /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source) ?? []
      // Astro has checked the frontmatter by now. Values may be quoted or not.
      const field = (name: string): string | undefined => {
        const [, json, plain] =
          new RegExp(`^${name}: *(?:("(?:[^"\\\\]|\\\\.)*")|(.*))`, "m").exec(
            frontmatter
          ) ?? []
        return json
          ? JSON.parse(json)
          : plain?.trim().replace(/^'(.*)'$/, "$1") || undefined
      }
      return {
        slug: file.slice(0, -3),
        title: field("title") ?? "",
        shortTitle: field("shortTitle"),
        date: field("date") ?? "",
        category: field("category") ?? "General",
        readingTime: getReadingTime(body)
      }
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))

/** Resvg draws an hsl() with decimals, as most tokens have, in black. */
const rgba = (h: number, s: number, l: number, alpha: string) => {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    const part = Math.min(k - 3, 9 - k, 1)
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, part)))
  }
  return `rgba(${channel(0)}, ${channel(8)}, ${channel(4)}, ${alpha})`
}

const TONES = /\.t-[a-z]+/

/**
 * The styles in article-thumb.css, for a renderer that knows neither variables
 * nor `:is()`: the dark theme's values are written in, and a rule that uses its
 * tone's colour is repeated for each tone.
 */
export function thumbStyles(thumbCss: string, globalsCss: string) {
  const tokens = new Map<string, string>()
  // The dark block comes second, so its values win.
  for (const selector of [":root", ".dark"]) {
    const block = globalsCss.split(`\n  ${selector} {`)[1].split("\n  }")[0]
    for (const [, name, value] of block.matchAll(/(--[\w-]+):\s*([^;]+);/g))
      tokens.set(name, value)
  }
  const resolve = (css: string) =>
    css
      .replace(/var\((--[\w-]+)\)/g, (use, name) => tokens.get(name) ?? use)
      .replace(
        /hsl\(([^\s)]+) ([^\s)]+) ([^\s)]+)(?: \/ ([^)]+))?\)/g,
        (_, h, s, l, alpha = "1") =>
          rgba(parseFloat(h), parseFloat(s) / 100, parseFloat(l) / 100, alpha)
      )

  const rules = [
    ...thumbCss
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .matchAll(/([^{}]+)\{([^{}]*)\}/g)
  ].map(([, selector, body]) => ({
    selector: selector.replace(/\s+/g, " ").trim(),
    body: resolve(body.replace(/\s+/g, " ").trim())
  }))

  const tones = new Map<string, string>()
  for (const { selector, body } of rules) {
    const tone = TONES.exec(selector)?.[0]
    if (tone) tones.set(tone, body)
  }

  return rules
    .filter(
      ({ selector }) => selector !== ".article-thumb" && !TONES.test(selector)
    )
    .flatMap(({ selector, body }) => {
      const inner = selector.replace(/^\.article-thumb /, "")
      const list = /^:is\((.*)\)$/.exec(inner)?.[1].split(/, ?/) ?? [inner]
      if (!body.includes("var(")) return `${list.join(", ")} { ${body} }`
      return [...tones].map(([tone, colours]) => {
        const own = body.replace(
          /var\((--\w+)\)/g,
          (_, name) => new RegExp(`${name}: ([^;]+);`).exec(colours)![1]
        )
        return `${list.map((s) => `${tone} ${s}`).join(", ")} { ${own} }`
      })
    })
    .join("\n")
}

let assets: { css: string; fonts: Uint8Array[] } | undefined
const loadAssets = () =>
  (assets ??= {
    css: thumbStyles(
      read("src/styles/article-thumb.css"),
      read("src/styles/globals.css")
    ),
    fonts: [
      "public/og/fonts/inter-700.ttf",
      "scripts/og/fonts/letters-700.ttf"
    ].map((file) => readFileSync(path.join(ROOT, file)))
  })

/**
 * A thumbnail filling a box, as an image. Satori cannot lay out SVG text, so it
 * is drawn first. A wider box shows more at the sides, as the article page
 * does.
 */
function thumbImage(article: ArticleThumbInput, width: number, height: number) {
  const { css, fonts } = loadAssets()
  const units = (THUMB_HEIGHT * width) / height
  const left = (THUMB_WIDTH - units) / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} 0 ${units} ${THUMB_HEIGHT}" font-family="Inter"><style>${css}</style>${drawArticleThumb(article)}</svg>`
  const resvg = new Resvg(svg, {
    font: { fontBuffers: fonts, defaultFontFamily: "Inter" }
  })
  const image = resvg.render()
  try {
    const src = `data:image/png;base64,${Buffer.from(image.asPng()).toString("base64")}`
    return el({ width, height }, undefined, "img", { src, width, height })
  } finally {
    image.free()
    resvg.free()
  }
}

/** The thumbnail set into a panel, as on /articles and the /tools card. */
const inset = (article: ArticleThumbInput, width: number, height: number) =>
  el(
    {
      width,
      height,
      backgroundColor: PAPER,
      borderRadius: 14,
      overflow: "hidden"
    },
    [thumbImage(article, width, height)]
  )

const PADDING = 16

export const articleCard = (article: CardArticle, logo: string) =>
  card(
    {
      title: cardTitle(article),
      facts: [article.category, article.readingTime],
      logo
    },
    [
      panel({ height: HEIGHT, padding: PADDING }, [
        inset(article, WIDTH - 2 * PADDING, HEIGHT - 2 * PADDING)
      ])
    ]
  )

/** The newest articles, three to a row, in tiles like the /tools card's. */
export const articlesCard = (articles: CardArticle[], logo: string) => {
  const width = 346
  const tile = (article: CardArticle) =>
    panel({ width, height: (HEIGHT - GAP) / 2, padding: PADDING }, [
      inset(article, width - 2 * PADDING, 122),
      bold(cardTitle(article), { marginTop: 10, fontSize: 22 })
    ])
  const newest = articles.slice(0, ARTICLES_CARD_COUNT)
  return card(
    {
      title: "Guides for NTU students",
      facts: [`${articles.length} guides from NTUMods`],
      logo
    },
    [0, 3].map((from) =>
      el(
        { justifyContent: "space-between", marginTop: from === 0 ? 0 : GAP },
        newest.slice(from, from + 3).map(tile)
      )
    )
  )
}

// Markdown for module pages (/mods/CODE and /mods/CODE/YEAR/SEMESTER), the
// bulk of the site: ~34k of its pages once every offering is prerendered.
//
// The body comes from the module data (renderModuleMarkdown), as it always
// did. What the HTML is still needed for is the frontmatter: the page's <h1>,
// meta description, canonical URL and JSON-LD. Parsing a whole module page
// into a DOM for that took ~10 ms a page, so this reads them from a small
// fragment instead: the <head> without its stylesheet and scripts, plus the
// <h1>. Same parser and same selectors as the other pages, a fraction of the
// input. Runs in worker threads; see build-markdown.mjs.

import { readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { createDocument } from "@mixmark-io/domino"

import { MARKDOWN_FOOTER } from "../../src/lib/markdown-footer.ts"
import {
  markdownFrontmatter,
  markdownPath
} from "../../src/lib/markdown/metadata.ts"

import { modulePage } from "./data.mjs"
import { normaliseMarkdown } from "./normalise.mjs"

export const MODULE_PAGE = /^\/mods\/[A-Z0-9]+(?:\/\d{4}\/[12ST])?$/

const LD_JSON =
  /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script\s*>/gi
const RAW_TEXT = /<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi

/**
 * The tags the frontmatter reads, as a small document: the head without the
 * contents of its style and script elements, and the first <h1> in <main> (or
 * <body>), which is what `content.querySelector("h1")` finds.
 */
function metadataDocument(html) {
  const headStart = html.search(/<head[\s>]/i)
  const headEnd = html.search(/<\/head\s*>/i)
  const head =
    headStart === -1 || headEnd === -1
      ? ""
      : html.slice(headStart, headEnd).replace(RAW_TEXT, "")
  const mainStart = html.search(/<main[\s>]/i)
  const from = mainStart === -1 ? html.search(/<body[\s>]/i) : mainStart
  const h1Start = from === -1 ? -1 : html.slice(from).search(/<h1[\s>]/i)
  let h1 = ""
  if (h1Start !== -1) {
    const start = from + h1Start
    const end = html.indexOf("</h1>", start)
    if (end !== -1) h1 = html.slice(start, end + 5)
  }
  return createDocument(
    `<!doctype html><html>${head}</head><body>${h1}</body></html>`
  )
}

export async function renderModulePage({ page, source, site, lastUpdated }) {
  const url = new URL(page, site)
  const html = await readFile(source, "utf8")
  const document = metadataDocument(html)

  const canonical =
    document
      .querySelector('head link[rel="canonical"]')
      ?.getAttribute("href") ?? url.href
  const title =
    document.querySelector("h1")?.textContent.trim() || document.title.trim()
  const description =
    document
      .querySelector('head meta[name="description"]')
      ?.getAttribute("content") ?? ""
  const alternate = document
    .querySelector('head link[rel="alternate"][type="text/markdown"]')
    ?.getAttribute("href")
  if (alternate !== markdownPath(page))
    throw new Error("Missing Markdown alternate for " + page)

  const metadata = markdownFrontmatter({
    title,
    description,
    url: canonical,
    lastUpdated:
      document
        .querySelector('head meta[property="article:modified_time"]')
        ?.getAttribute("content") ?? lastUpdated
  })
  const structuredData = Array.from(html.matchAll(LD_JSON), ([, json]) =>
    JSON.parse(json)
  )
  const body = normaliseMarkdown(await modulePage({ page, url }))
  const jsonLd = structuredData.length
    ? "```json\n" +
      JSON.stringify(
        structuredData.length === 1 ? structuredData[0] : structuredData,
        null,
        2
      ) +
      "\n```"
    : ""
  const markdown = [metadata, body, jsonLd, "---\n\n" + MARKDOWN_FOOTER]
    .filter(Boolean)
    .join("\n\n")
  await writeFile(
    join("dist/client", markdownPath(page).slice(1)),
    `${markdown}\n`,
    {
      flag: "wx"
    }
  )
}

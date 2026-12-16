// What every page's Markdown file shares, whichever way its body is made: the
// frontmatter read from the page's <head>, the JSON-LD block, the footer and
// where the file goes.

import { join } from "node:path"

import { MARKDOWN_FOOTER } from "../../src/lib/markdown-footer.ts"
import {
  markdownFrontmatter,
  markdownPath
} from "../../src/lib/markdown/metadata.ts"

/** Where a page's Markdown is written: beside its HTML in dist/client. */
export const markdownFile = (page) =>
  join("dist/client", markdownPath(page).slice(1))

/**
 * The frontmatter fields a page's <head> holds: its canonical URL, meta
 * description and modified time. Also checks that the page links its Markdown.
 */
export function readHead(document, page, url) {
  const read = (selector, attribute) =>
    document.querySelector(`head ${selector}`)?.getAttribute(attribute)
  if (
    read('link[rel="alternate"][type="text/markdown"]', "href") !==
    markdownPath(page)
  )
    throw new Error("Missing Markdown alternate for " + page)
  return {
    canonical: read('link[rel="canonical"]', "href") ?? url.href,
    description: read('meta[name="description"]', "content") ?? "",
    modifiedTime: read('meta[property="article:modified_time"]', "content")
  }
}

/** A page's whole Markdown file: frontmatter, body, its JSON-LD, the footer. */
export function markdownDocument({ frontmatter, body, structuredData }) {
  const jsonLd = structuredData.length
    ? "```json\n" +
      JSON.stringify(
        structuredData.length === 1 ? structuredData[0] : structuredData,
        null,
        2
      ) +
      "\n```"
    : ""
  const parts = [
    markdownFrontmatter(frontmatter),
    body,
    jsonLd,
    "---\n\n" + MARKDOWN_FOOTER
  ]
  return `${parts.filter(Boolean).join("\n\n")}\n`
}

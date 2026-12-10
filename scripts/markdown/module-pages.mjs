// Markdown for module pages (/mods/CODE and /mods/CODE/YEAR/SEMESTER), the
// bulk of the site: ~34k of its pages once every offering is prerendered.
//
// The title and body come from the module data, as in the on-demand route
// (src/lib/server/edge/module-markdown.ts). The HTML is only read for its
// <head> (canonical URL, description, modified time) and JSON-LD. Parsing a
// whole module page into a DOM took ~10 ms a page, so this parses a few tags
// of the head alone. Runs in worker threads; see build-markdown.mjs.

import { readFileSync, writeFileSync } from "node:fs"
import { createDocument } from "@mixmark-io/domino"

import { renderModuleMarkdown } from "../../src/lib/markdown/module.ts"
import { MODULE_PAGE_PATH } from "../../src/lib/module-url.ts"
import {
  getLatestSemester,
  getModuleExamData,
  getModuleIndexesData,
  getModuleMetadata,
  getModuleSemesters
} from "../../src/lib/server/db/repo.ts"

import { normaliseMarkdown } from "./normalise.mjs"
import { markdownDocument, markdownFile, readHead } from "./output.mjs"

const LD_JSON =
  /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script\s*>/gi

// The <link> and <meta> tags in a page's <head>: all readHead needs. Parsing
// just these, not the whole head (~67 KB of inlined CSS and scripts), costs a
// fifth as much.
const HEAD_TAG = /<(?:link|meta)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi

function headDocument(html) {
  const end = html.search(/<\/head\s*>/i)
  const tags = end === -1 ? [] : (html.slice(0, end).match(HEAD_TAG) ?? [])
  return createDocument(
    `<!doctype html><html><head>${tags.join("")}</head></html>`
  )
}

export async function renderModulePage({ page, source, site, lastUpdated }) {
  const url = new URL(page, site)
  // Synchronous on purpose: each worker thread does nothing else, and the
  // async calls cost more in scheduling than the reads and writes themselves.
  const html = readFileSync(source, "utf8")
  const head = readHead(headDocument(html), page, url)

  // /mods/CODE shows the module's newest offering and lists the others;
  // /mods/CODE/YEAR/SEMESTER shows that offering alone, with its
  // prerequisites.
  const [, code, pageYear, pageSemester] = MODULE_PAGE_PATH.exec(page)
  const [latest, offerings] = await Promise.all([
    getLatestSemester(),
    getModuleSemesters(code)
  ])
  const { year, semester } = pageYear
    ? { year: pageYear, semester: pageSemester }
    : (offerings[0] ?? {})
  const [moduleData, indexes, exam] = year
    ? await Promise.all([
        getModuleMetadata(code, year, semester),
        getModuleIndexesData(code, year, semester),
        getModuleExamData(code, year, semester)
      ])
    : []
  if (!moduleData) throw new Error(`Missing module data for ${page}`)

  const body = renderModuleMarkdown({
    moduleData,
    indexes,
    exam,
    isCurrentOffering: year === latest.year && semester === latest.semester,
    year,
    semester,
    otherSemesters: pageYear
      ? []
      : offerings.filter(
          (offering) => offering.year !== year || offering.semester !== semester
        ),
    origin: url.origin
  })
  const markdown = markdownDocument({
    frontmatter: {
      title: `${code} ${moduleData.title}`,
      // /mods/CODE falls back to its page's description, as it always has; a
      // semester page to the on-demand route's.
      description:
        moduleData.description ??
        (pageYear
          ? `Module details and class indexes for ${code}.`
          : head.description),
      url: head.canonical,
      lastUpdated: head.modifiedTime ?? lastUpdated
    },
    body: normaliseMarkdown(body),
    structuredData: Array.from(html.matchAll(LD_JSON), ([, json]) =>
      JSON.parse(json)
    )
  })
  writeFileSync(markdownFile(page), markdown, { flag: "wx" })
}

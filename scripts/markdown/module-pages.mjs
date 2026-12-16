// Markdown for /mods/CODE module pages (~4,420 pages). Offering pages
// (/mods/CODE/YEAR/SEMESTER) are written directly by scripts/offering-worker.mjs.
//
// Everything comes from the module data and the same helpers the Astro pages
// use: the body from renderModuleMarkdown, and the frontmatter's title,
// description, canonical URL and JSON-LD from module-meta/json-ld. No HTML is
// read and no DOM is parsed. Runs in worker threads; see build-markdown.mjs.

import { writeFileSync } from "node:fs"

import { breadcrumbListJsonLd, courseJsonLd } from "../../src/lib/json-ld.ts"
import { renderModuleMarkdown } from "../../src/lib/markdown/module.ts"
import { buildModuleMeta } from "../../src/lib/module-meta.ts"
import { getModuleUrl, MODULE_PAGE_PATH } from "../../src/lib/module-url.ts"
import {
  getModuleExamData,
  getModuleIndexesData,
  getModuleMetadata
} from "../../src/lib/server/db/repo.ts"

import { normaliseMarkdown } from "./normalise.mjs"
import { markdownDocument, markdownFile } from "./output.mjs"

export async function renderModulePage({
  page,
  site,
  lastUpdated,
  latestSemester,
  moduleLatest,
  otherSemesters = []
}) {
  const url = new URL(page, site)
  const [, code] = MODULE_PAGE_PATH.exec(page)
  if (!moduleLatest) throw new Error(`Missing module data for ${page}`)

  const { year, semester } = moduleLatest
  const [moduleData, indexes, exam] = await Promise.all([
    getModuleMetadata(code, year, semester),
    getModuleIndexesData(code, year, semester),
    getModuleExamData(code, year, semester)
  ])
  if (!moduleData) throw new Error(`Missing module data for ${page}`)

  const isCurrentOffering =
    year === latestSemester.year && semester === latestSemester.semester
  const canonicalPath = getModuleUrl(code)

  const structuredData = [
    isCurrentOffering && moduleData.description?.trim()
      ? courseJsonLd({
          code,
          title: moduleData.title,
          description: moduleData.description,
          credits: moduleData.au
        })
      : null,
    breadcrumbListJsonLd([
      { name: "Mods", href: "/mods" },
      { name: `${code} ${moduleData.title}`, href: canonicalPath }
    ])
  ].filter(Boolean)

  const body = renderModuleMarkdown({
    moduleData,
    indexes,
    exam,
    isCurrentOffering,
    year,
    semester,
    otherSemesters,
    origin: url.origin
  })
  const markdown = markdownDocument({
    frontmatter: {
      title: `${code} ${moduleData.title}`,
      description:
        moduleData.description ?? buildModuleMeta(code, moduleData).description,
      url: new URL(canonicalPath, site).href,
      lastUpdated
    },
    body: normaliseMarkdown(body),
    structuredData
  })
  writeFileSync(markdownFile(page), markdown, { flag: "wx" })
}

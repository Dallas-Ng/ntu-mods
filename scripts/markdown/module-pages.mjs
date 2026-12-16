// Markdown for module pages (/mods/CODE and /mods/CODE/YEAR/SEMESTER), the
// bulk of the site: ~34k of its pages once every offering is prerendered.
//
// Everything comes from the module data and the same helpers the Astro pages
// use: the body from renderModuleMarkdown, and the frontmatter's title,
// description, canonical URL and JSON-LD from module-meta/json-ld. No HTML is
// read and no DOM is parsed. Runs in worker threads; see build-markdown.mjs.

import { writeFileSync } from "node:fs"

import {
  breadcrumbListJsonLd,
  courseInstanceJsonLd,
  courseJsonLd
} from "../../src/lib/json-ld.ts"
import { renderModuleMarkdown } from "../../src/lib/markdown/module.ts"
import { buildModuleMeta } from "../../src/lib/module-meta.ts"
import {
  getModuleUrl,
  getModuleVersionUrl,
  MODULE_PAGE_PATH
} from "../../src/lib/module-url.ts"
import {
  getModuleExamData,
  getModuleIndexesData,
  getModuleMetadata
} from "../../src/lib/server/db/repo.ts"
import { snapshotFingerprint } from "../../src/lib/sitemap-policy.ts"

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
  const [, code, pageYear, pageSemester] = MODULE_PAGE_PATH.exec(page)
  if (!moduleLatest) throw new Error(`Missing module data for ${page}`)
  // /mods/CODE shows the module's newest offering and lists the others;
  // /mods/CODE/YEAR/SEMESTER shows that offering alone, with its
  // prerequisites.
  const year = pageYear ?? moduleLatest.year
  const semester = pageSemester ?? moduleLatest.semester
  const [moduleData, indexes, exam] = await Promise.all([
    getModuleMetadata(code, year, semester),
    getModuleIndexesData(code, year, semester),
    getModuleExamData(code, year, semester)
  ])
  if (!moduleData) throw new Error(`Missing module data for ${page}`)

  const isCurrentOffering =
    year === latestSemester.year && semester === latestSemester.semester
  // A semester page declares /mods/CODE canonical when it is the module's
  // newest offering or reads the same as it, matching ModsOfferingPage.astro.
  const canonicalToLatest =
    !pageYear ||
    (year === moduleLatest.year && semester === moduleLatest.semester) ||
    snapshotFingerprint(moduleData) === moduleLatest.fingerprint
  const canonicalPath =
    pageYear && !canonicalToLatest
      ? getModuleVersionUrl(code, year, semester)
      : getModuleUrl(code)

  const semName = semester === "S" ? "Special Term" : `Semester ${semester}`
  const semLabel = `AY${year}/${parseInt(year) + 1} ${semName}`
  const structuredData = pageYear
    ? [
        breadcrumbListJsonLd([
          { name: "Mods", href: "/mods" },
          { name: code, href: getModuleUrl(code) },
          {
            name: semLabel,
            href: getModuleVersionUrl(code, year, semester)
          }
        ]),
        canonicalToLatest
          ? null
          : courseInstanceJsonLd({
              code,
              year,
              semester,
              name: `${moduleData.title} (${semLabel})`
            })
      ].filter(Boolean)
    : [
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
          { name: `${code} ${moduleData.title}`, href: getModuleUrl(code) }
        ])
      ].filter(Boolean)

  const body = renderModuleMarkdown({
    moduleData,
    indexes,
    exam,
    isCurrentOffering,
    year,
    semester,
    otherSemesters: pageYear ? [] : otherSemesters,
    origin: url.origin
  })
  const markdown = markdownDocument({
    frontmatter: {
      title: `${code} ${moduleData.title}`,
      // /mods/CODE falls back to its page's meta description
      // (buildModuleMeta), as the static page does; a semester page to the
      // on-demand route's.
      description:
        moduleData.description ??
        (pageYear
          ? `Module details and class indexes for ${code}.`
          : buildModuleMeta(code, moduleData).description),
      url: new URL(canonicalPath, site).href,
      lastUpdated
    },
    body: normaliseMarkdown(body),
    structuredData
  })
  writeFileSync(markdownFile(page), markdown, { flag: "wx" })
}

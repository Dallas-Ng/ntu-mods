import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { parentPort, workerData } from "node:worker_threads"

import {
  breadcrumbListJsonLd,
  courseInstanceJsonLd
} from "../src/lib/json-ld.ts"
import { renderModuleMarkdown } from "../src/lib/markdown/module.ts"
import { getModuleUrl, getModuleVersionUrl } from "../src/lib/module-url.ts"
import {
  escapeAttr,
  escapeHtml,
  getOfferingHeadMeta,
  renderOfferingBodyHtml
} from "../src/lib/render-offering-html.ts"
import {
  getAllModuleMetadata,
  readExams,
  readIndexes
} from "../src/lib/server/db/json-source.ts"
import { snapshotFingerprint } from "../src/lib/sitemap-policy.ts"

import { normaliseMarkdown } from "./markdown/normalise.mjs"
import { markdownDocument } from "./markdown/output.mjs"

// One of build-offering-pages.mjs's workers. Shards are whole semesters, so
// each semester's metadata, indexes and exams JSON is parsed once per worker
// that owns it, then stamped into HTML and Markdown for every offering in it.
const {
  shards,
  outDir,
  site,
  htmlOrigin,
  lastUpdated,
  latestSemester,
  moduleLatest,
  literals,
  slots
} = workerData

const createdDirs = new Set()
let written = 0

for (const shard of shards) {
  const { year, semester, offerings } = shard
  const metadata = getAllModuleMetadata(year, semester)
  const indexesByCode = readIndexes(`${year}_${semester}`)
  const examsByCode = readExams(`${year}_${semester}`)

  for (const { code } of offerings) {
    const rawModule = metadata[code]
    if (!rawModule)
      throw new Error(
        `Missing module data for /mods/${code}/${year}/${semester}`
      )
    const latest = moduleLatest.get(code)
    if (!latest)
      throw new Error(
        `Missing latest module data for /mods/${code}/${year}/${semester}`
      )

    const indexes = indexesByCode[code] ?? {}
    const exam = examsByCode[code] ?? null
    const isCurrentOffering =
      year === latestSemester.year && semester === latestSemester.semester
    // A semester page declares /mods/CODE canonical when it is the module's
    // newest offering or reads the same as it, matching module-pages.mjs.
    const canonicalToLatest =
      (year === latest.year && semester === latest.semester) ||
      snapshotFingerprint(rawModule) === latest.fingerprint

    const page = `/mods/${code}/${year}/${semester}`
    const htmlModuleData = { ...rawModule }
    delete htmlModuleData.prerequisite
    const props = {
      code,
      year,
      semester,
      moduleData: htmlModuleData,
      indexes,
      exam,
      isCurrentOffering,
      canonicalToLatest
    }
    const meta = getOfferingHeadMeta(props)
    const bodyHtml = renderOfferingBodyHtml(props)
    const values = [
      escapeHtml(meta.title),
      escapeAttr(meta.title),
      escapeAttr(meta.description),
      escapeAttr(new URL(meta.canonical, htmlOrigin).toString()),
      escapeAttr(`${meta.markdownFor}.md`),
      bodyHtml,
      escapeAttr(meta.ogImage),
      escapeAttr(meta.ogImageAlt)
    ]
    let html = literals[0]
    for (let i = 0; i < slots.length; i++) {
      html += values[slots[i]] + literals[i + 1]
    }

    const htmlPath = join(outDir, "mods", code, year, `${semester}.html`)
    const htmlDir = dirname(htmlPath)
    if (!createdDirs.has(htmlDir)) {
      mkdirSync(htmlDir, { recursive: true })
      createdDirs.add(htmlDir)
    }
    writeFileSync(htmlPath, html)

    // Markdown matches scripts/markdown/module-pages.mjs byte for byte.
    const url = new URL(page, site)
    const semName = semester === "S" ? "Special Term" : `Semester ${semester}`
    const semLabel = `AY${year}/${parseInt(year) + 1} ${semName}`
    const canonicalPath = canonicalToLatest
      ? getModuleUrl(code)
      : getModuleVersionUrl(code, year, semester)
    const structuredData = [
      breadcrumbListJsonLd([
        { name: "Mods", href: "/mods" },
        { name: code, href: getModuleUrl(code) },
        { name: semLabel, href: getModuleVersionUrl(code, year, semester) }
      ]),
      canonicalToLatest
        ? null
        : courseInstanceJsonLd({
            code,
            year,
            semester,
            name: `${rawModule.title} (${semLabel})`
          })
    ].filter(Boolean)
    const markdownBody = renderModuleMarkdown({
      moduleData: rawModule,
      indexes,
      exam,
      isCurrentOffering,
      year,
      semester,
      otherSemesters: [],
      origin: url.origin
    })
    const markdown = markdownDocument({
      frontmatter: {
        title: `${code} ${rawModule.title}`,
        description:
          rawModule.description ??
          `Module details and class indexes for ${code}.`,
        url: new URL(canonicalPath, site).href,
        lastUpdated: lastUpdated.get(page)
      },
      body: normaliseMarkdown(markdownBody),
      structuredData
    })
    writeFileSync(
      join(outDir, "mods", code, year, `${semester}.md`),
      markdown,
      { flag: "wx" }
    )

    written += 1
  }
}

parentPort.postMessage(written)

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises"
import { availableParallelism } from "node:os"
import { join, relative } from "node:path"
import { Worker } from "node:worker_threads"
import { createDocument } from "@mixmark-io/domino"

import { NAV_MENUS } from "../src/components/nav/menus.ts"
import { siteConfig } from "../src/config/site.ts"
import { MCP_CLIENTS } from "../src/lib/developers/mcp-clients.ts"
import { DEV_LINKS } from "../src/lib/developers/pages.ts"
import {
  AGENT_SEARCH_INDEX,
  SEARCH_SHARDS,
  searchShard,
  searchTerms
} from "../src/lib/agent-search.ts"
import {
  getModuleMetadata,
  getModuleSemesters,
  latestOfferings,
  semestersWithOfferings
} from "../src/lib/server/db/json-source.ts"
import { snapshotFingerprint } from "../src/lib/sitemap-policy.ts"

import { prepareDocument, renderDocument } from "./markdown/document.mjs"
import { MODULE_PAGE_PATH } from "../src/lib/module-url.ts"
import { renderPage } from "./markdown/pages.mjs"
import { normaliseMarkdown } from "./markdown/normalise.mjs"
import { markdownDocument, markdownFile, readHead } from "./markdown/output.mjs"

const assets = "dist/client"
const site = new URL(process.env.SITE_URL || siteConfig.url)
const pageSources = new Map()
for (const file of await readdir(assets, {
  recursive: true,
  withFileTypes: true
})) {
  if (!file.isFile() || !file.name.endsWith(".html")) continue
  const source = join(file.parentPath, file.name)
  const page = `/${relative(assets, source)}`.replace(/(?:\/index)?\.html$/, "")
  pageSources.set(page || "/", source)
}

// The sitemap only includes source-backed dates. An export is not a content update.
const lastUpdated = new Map()
const sitemapUrls = new Set()
for (const name of (await readdir(assets)).filter((file) =>
  /^sitemap-\d+\.xml$/.test(file)
)) {
  const xml = await readFile(join(assets, name), "utf8")
  for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g))
    sitemapUrls.add(new URL(url).href)
  for (const [, url, date] of xml.matchAll(
    /<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g
  )) {
    lastUpdated.set(new URL(url).pathname, date)
  }
}

// Include links in collapsed site menus and the developer sidebar. The
// prerendered homepage also includes footer links and the home link.
const homepage = createDocument(await readFile(pageSources.get("/"), "utf8"))
const navigation = new Set(
  [
    ...Array.from(
      homepage.querySelectorAll("header a[href], footer a[href]"),
      (link) => link.getAttribute("href")
    ),
    ...siteConfig.navLinks.map((link) => link.route),
    ...Object.values(NAV_MENUS).flatMap((menu) => [
      menu.footer?.href,
      ...[...menu.items, ...(menu.aside?.items ?? [])].flatMap((item) => [
        item.href,
        item.guide?.href
      ])
    ]),
    ...DEV_LINKS.map((link) => link.href),
    ...MCP_CLIENTS.map((client) => `/developers/mcp/${client.id}`)
  ]
    .filter(Boolean)
    .map((href) => new URL(href, site))
    .filter((url) => url.origin === site.origin)
    .map((url) => url.pathname.replace(/\/$/, "") || "/")
)

let pages = 0
const searchPages = []
const searchPostings = new Map()
function indexPage({ url, title, description, text }) {
  const pageIndex = searchPages.length
  searchPages.push({
    url,
    title,
    description: (description || text).slice(0, 320)
  })
  const weights = new Map(searchTerms(text).map((term) => [term, 1]))
  for (const term of searchTerms(description)) weights.set(term, 4)
  for (const term of searchTerms(title)) weights.set(term, 8)
  for (const [term, weight] of weights) {
    if (!searchPostings.has(term)) searchPostings.set(term, [])
    searchPostings.get(term).push([pageIndex, weight])
  }
}

// Module pages are nearly all of the site and are rendered from data, so they
// skip the DOM below and are written by worker threads (one per core), which
// start first and run alongside the other pages. They are searchable through
// the sitemap loop further down, by title and description: the full text of
// every offering would make the index too large to serve.
const latestModules = new Map(
  latestOfferings().map((entry) => [entry.code, entry])
)
const [newestSemester] = semestersWithOfferings()
const latestSemester = {
  year: newestSemester.year,
  semester: newestSemester.semester
}
// Each code's newest offering, with the fingerprint repo.getModuleOffering
// compares, computed here so workers never have to load every semester.
const moduleLatest = new Map(
  [...latestModules].map(([code, entry]) => [
    code,
    {
      year: entry.year,
      semester: entry.semester,
      fingerprint: snapshotFingerprint(entry.raw)
    }
  ])
)
const modulePages = []
const otherPages = []
for (const [page, source] of pageSources) {
  const match = MODULE_PAGE_PATH.exec(page)
  if (match) {
    // Offering pages (/mods/CODE/YEAR/SEM) are written with their HTML by
    // scripts/build-offering-pages.mjs. /mods/CODE stays here.
    if (match[2]) continue
    modulePages.push([page, lastUpdated.get(page)])
  } else if (
    page === "/_offering-shell" ||
    page === "/offering-shell" ||
    page === "/mods/offering-shell"
  ) {
    // The offering shell is consumed and deleted by build-offering-pages.mjs.
    continue
  } else {
    otherPages.push([page, source])
  }
}

// Group module pages by the semester whose JSON they read (/mods/CODE uses
// the module's newest offering), then give whole semesters to workers,
// balancing total pages per worker. Each semester's files are parsed by one
// worker instead of every worker.
const semesterShards = new Map()
const moduleOtherSemesters = new Map()
for (const entry of modulePages) {
  const [page] = entry
  const [, code, year, semester] = MODULE_PAGE_PATH.exec(page)
  const latest = moduleLatest.get(code)
  const key = year
    ? `${year}_${semester}`
    : latest
      ? `${latest.year}_${latest.semester}`
      : ""
  let shard = semesterShards.get(key)
  if (!shard) semesterShards.set(key, (shard = []))
  shard.push(entry)
  if (year || moduleOtherSemesters.has(code)) continue
  moduleOtherSemesters.set(
    code,
    latest
      ? getModuleSemesters(code)
          .map(({ year: y, semester: s }) => ({ year: y, semester: s }))
          .filter(
            (s) => s.year !== latest.year || s.semester !== latest.semester
          )
      : []
  )
}

const requestedWorkers = (() => {
  const raw = process.env.ASTRO_PRERENDER_WORKERS?.trim()
  if (raw && /^\d+$/.test(raw)) {
    const n = Number(raw)
    if (n > 0) return n
  }
  return null
})()
const workerCount =
  requestedWorkers ??
  Math.min(
    availableParallelism(),
    Math.max(1, Math.ceil(modulePages.length / 250))
  )
const workerPages = Array.from({ length: workerCount }, () => [])
const workerLoads = Array.from({ length: workerCount }, () => 0)
for (const pages of [...semesterShards.values()].sort(
  (a, b) => b.length - a.length
)) {
  let target = 0
  for (let i = 1; i < workerCount; i++)
    if (workerLoads[i] < workerLoads[target]) target = i
  for (const page of pages) workerPages[target].push(page)
  workerLoads[target] += pages.length
}

/** Writes `pages`' Markdown on a worker thread; resolves to how many. */
function runModuleWorker(pages) {
  const latestByCode = new Map()
  const otherSemestersByCode = new Map()
  for (const [page] of pages) {
    const [, code, year] = MODULE_PAGE_PATH.exec(page)
    if (!latestByCode.has(code))
      latestByCode.set(code, moduleLatest.get(code) ?? null)
    if (!year && moduleOtherSemesters.has(code))
      otherSemestersByCode.set(code, moduleOtherSemesters.get(code))
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./markdown/module-worker.mjs", import.meta.url),
      {
        workerData: {
          pages,
          site: site.href,
          latestSemester,
          latestByCode,
          otherSemestersByCode
        }
      }
    )
    worker.once("message", resolve)
    worker.once("error", reject)
    worker.once("exit", (code) => {
      if (code !== 0)
        reject(new Error(`Markdown worker exited with code ${code}`))
    })
  })
}

const moduleWorkers = Promise.all(workerPages.map(runModuleWorker))

for (const [page, source] of otherPages) {
  const url = new URL(page, site)
  const document = createDocument(await readFile(source, "utf8"))
  // Astro emits HTML stubs for redirects. Preserve the ordinary redirect path.
  if (document.querySelector('meta[http-equiv="refresh"]')) continue

  const content = document.querySelector("main") ?? document.body
  const head = readHead(document, page, url)
  const title =
    content.querySelector("h1")?.textContent.trim() || document.title.trim()
  const structuredData = Array.from(
    document.querySelectorAll('script[type="application/ld+json"]'),
    (script) => JSON.parse(script.textContent)
  )
  prepareDocument(content)
  if (
    new URL(head.canonical, site).href === url.href &&
    !document.querySelector('head meta[name="robots"][content*="noindex"]')
  ) {
    indexPage({
      url: head.canonical,
      title,
      description: head.description,
      text: content.textContent.replace(/\s+/g, " ").trim()
    })
  }
  const append = []
  const rendered = await renderPage({ page, document, content, url, append })
  const sections =
    rendered === undefined
      ? renderDocument({ document, content, url, navigation, pageSources })
      : [rendered]
  const body = normaliseMarkdown(
    [...sections, ...append].filter(Boolean).join("\n\n")
  )
  const markdown = markdownDocument({
    frontmatter: {
      title,
      description: head.description,
      url: head.canonical,
      lastUpdated: head.modifiedTime ?? lastUpdated.get(page)
    },
    body,
    structuredData
  })
  await writeFile(markdownFile(page), markdown, { flag: "wx" })
  pages++
}

for (const written of await moduleWorkers) pages += written

if (!pages)
  throw new Error("No prerendered pages found for Markdown generation")

// Module pages, which the loop above skips, are indexed here from data.
for (const url of sitemapUrls) {
  const { pathname } = new URL(url)
  const module = /^\/mods\/([A-Z0-9]+)(?:\/(\d{4})\/(\d+))?$/.exec(pathname)
  if (!module) continue
  const [, code, year, semester] = module
  const offering = year ? { year, semester } : latestModules.get(code)
  if (!offering) continue
  const metadata = getModuleMetadata(code, offering.year, offering.semester)
  if (!metadata?.title) continue
  const term = year ? ` (AY${year}, Semester ${semester})` : ""
  indexPage({
    url,
    title: `${code} ${metadata.title}${term}`,
    description: metadata.description ?? "",
    text: ""
  })
}

const searchDir = join(assets, AGENT_SEARCH_INDEX.slice(1))
const shards = Array.from({ length: SEARCH_SHARDS }, () => Object.create(null))
for (const [term, postings] of searchPostings)
  shards[searchShard(term)][term] = postings

await mkdir(searchDir, { recursive: true })
await Promise.all([
  writeFile(join(searchDir, "pages.json"), JSON.stringify(searchPages)),
  ...shards.map((shard, id) =>
    writeFile(join(searchDir, `${id}.json`), JSON.stringify(shard))
  )
])
console.log(
  `[Markdown] Generated ${pages} static pages (${modulePages.length} module pages on ${workerCount} threads)`
)

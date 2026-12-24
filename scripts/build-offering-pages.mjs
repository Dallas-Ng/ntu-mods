// Stamps every /mods/CODE/YEAR/SEMESTER page (HTML and Markdown) from the
// Astro-rendered offering shell, in parallel worker threads. Runs after Astro
// has built the shell and the sitemap has been written; see
// scripts/build-post.mjs and scripts/offering-worker.mjs.
import { execFileSync } from "node:child_process"
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { availableParallelism } from "node:os"
import { join, resolve } from "node:path"
import { Worker } from "node:worker_threads"

import { prerenderSample } from "../src/astro/lib/prerender-sample.ts"
import { siteConfig } from "../src/config/site.ts"
import { markdownPath } from "../src/lib/markdown/metadata.ts"
import {
  allOfferings,
  latestOfferings,
  semestersWithOfferings
} from "../src/lib/server/db/json-source.ts"
import { snapshotFingerprint } from "../src/lib/sitemap-policy.ts"

const assets = "dist/client"
const site = new URL(process.env.SITE_URL || siteConfig.url)

function parseArgs(argv) {
  let scope = "current"
  let outDir = assets
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const [flag, inline] = arg.includes("=") ? arg.split(/=(.*)/s, 2) : [arg]
    const value = () => {
      if (inline !== undefined) return inline
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`)
      return argv[++i]
    }
    if (flag === "--scope") scope = value()
    else if (flag === "--out") outDir = value()
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (scope !== "current" && scope !== "all")
    throw new Error(`Invalid --scope ${scope}; expected current or all`)
  return { scope, outDir }
}

const { scope, outDir } = parseArgs(process.argv.slice(2))
const customOutDir = resolve(outDir) !== resolve(assets)

const parsePositiveInt = (raw) => {
  const value = raw?.trim()
  if (!value || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return n > 0 ? n : null
}

// Astro emits the shared offering shell at dist/client/mods/offering-shell.html.
// Move it out of dist/client to dist/offering-shell.html so it is never deployed,
// while still allowing a subsequent `pnpm build:archive` to stamp without
// re-running Astro.
const SHELL_SOURCE = join(assets, "mods", "offering-shell.html")
const SHELL_CACHE = join("dist", "offering-shell.html")

function readShell() {
  if (existsSync(SHELL_SOURCE)) {
    const shell = readFileSync(SHELL_SOURCE, "utf8")
    renameSync(SHELL_SOURCE, SHELL_CACHE)
    return shell
  }
  if (existsSync(SHELL_CACHE)) {
    return readFileSync(SHELL_CACHE, "utf8")
  }
  throw new Error(
    `Missing offering shell HTML (looked for ${SHELL_SOURCE} and ${SHELL_CACHE})`
  )
}

const BODY_START = "<span data-offering-body-start></span>"
const BODY_END = "<span data-offering-body-end></span>"

function shellTemplate(shell) {
  const start = shell.indexOf(BODY_START)
  const end = shell.indexOf(BODY_END)
  if (start === -1 || end === -1 || end < start)
    throw new Error("Offering shell is missing its body markers")
  // Drop the markers and the dummy class-union element between them.
  return (
    shell.slice(0, start) +
    "__OFFERING_BODY__" +
    shell.slice(end + BODY_END.length)
  )
}

const TITLE_TEXT = 0
const TITLE_ATTR = 1
const DESCRIPTION = 2
const CANONICAL = 3
const MARKDOWN = 4
const BODY = 5
const IMAGE = 6
const IMAGE_ALT = 7

const SHELL_TOKENS = [
  {
    text: "__OFFERING_TITLE__",
    slot: (template, index) =>
      template.charCodeAt(index - 1) === 62 ? TITLE_TEXT : TITLE_ATTR
  },
  { text: "__OFFERING_DESC__", slot: () => DESCRIPTION },
  {
    text: new URL("/__OFFERING_CANONICAL__", siteConfig.url).toString(),
    slot: () => CANONICAL
  },
  { text: markdownPath("/__OFFERING_MARKDOWN__"), slot: () => MARKDOWN },
  { text: "__OFFERING_BODY__", slot: () => BODY },
  { text: "__OFFERING_IMAGE__", slot: () => IMAGE },
  { text: "__OFFERING_IMAGE_ALT__", slot: () => IMAGE_ALT }
]

function tokenizeShell(template) {
  const literals = []
  const slots = []
  let position = 0
  while (position < template.length) {
    let next = null
    for (const token of SHELL_TOKENS) {
      const index = template.indexOf(token.text, position)
      if (index === -1) continue
      if (!next || index < next.index) next = { ...token, index }
    }
    if (!next) break
    literals.push(template.slice(position, next.index))
    slots.push(next.slot(template, next.index))
    position = next.index + next.text.length
  }
  literals.push(template.slice(position))
  for (const slot of [
    TITLE_TEXT,
    TITLE_ATTR,
    DESCRIPTION,
    CANONICAL,
    MARKDOWN,
    BODY,
    IMAGE,
    IMAGE_ALT
  ]) {
    if (!slots.includes(slot))
      throw new Error(`Offering shell is missing sentinel slot ${slot}`)
  }
  if (slots.filter((slot) => slot === BODY).length !== 1)
    throw new Error("Offering shell body sentinel must appear once")
  return { literals, slots }
}

// The sitemap only includes source-backed dates. An export is not a content update.
const lastUpdated = new Map()
for (const name of readdirSync(assets).filter((file) =>
  /^sitemap-\d+\.xml$/.test(file)
)) {
  const xml = readFileSync(join(assets, name), "utf8")
  for (const [, url, date] of xml.matchAll(
    /<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g
  )) {
    lastUpdated.set(new URL(url).pathname, date)
  }
}

const shell = readShell()
const { literals, slots } = tokenizeShell(shellTemplate(shell))

const [newestSemester] = semestersWithOfferings()
if (!newestSemester)
  throw new Error("No semester in src/data/api has any offerings")
const latestSemester = {
  year: newestSemester.year,
  semester: newestSemester.semester
}
const moduleLatest = new Map(
  latestOfferings().map((entry) => [
    entry.code,
    {
      year: entry.year,
      semester: entry.semester,
      fingerprint: snapshotFingerprint(entry.raw)
    }
  ])
)

const offerings =
  process.env.PRERENDER_MODULE_LIMIT !== undefined
    ? prerenderSample(allOfferings())
    : scope === "current"
      ? allOfferings().filter(
          (offering) =>
            offering.year === latestSemester.year &&
            offering.semester === latestSemester.semester
        )
      : allOfferings()

if (customOutDir) {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  cpSync(join(assets, "_astro"), join(outDir, "_astro"), { recursive: true })
  cpSync("public/_headers", join(outDir, "_headers"))
}

const semesterShards = new Map()
for (const offering of offerings) {
  const key = `${offering.year}_${offering.semester}`
  let shard = semesterShards.get(key)
  if (!shard) {
    shard = {
      year: offering.year,
      semester: offering.semester,
      offerings: []
    }
    semesterShards.set(key, shard)
  }
  shard.offerings.push(offering)
}

const requestedWorkers =
  parsePositiveInt(process.env.ASTRO_PRERENDER_WORKERS) ??
  availableParallelism()
const shardList = [...semesterShards.values()]
const workerCount = Math.max(1, Math.min(requestedWorkers, shardList.length))
const workerShards = Array.from({ length: workerCount }, () => [])
const workerLoads = Array.from({ length: workerCount }, () => 0)
for (const shard of [...shardList].sort(
  (a, b) => b.offerings.length - a.offerings.length
)) {
  let target = 0
  for (let i = 1; i < workerCount; i++)
    if (workerLoads[i] < workerLoads[target]) target = i
  workerShards[target].push(shard)
  workerLoads[target] += shard.offerings.length
}

function runOfferingWorker(shards) {
  if (shards.length === 0) return Promise.resolve(0)
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./offering-worker.mjs", import.meta.url),
      {
        workerData: {
          shards,
          outDir,
          site: site.href,
          htmlOrigin: siteConfig.url,
          lastUpdated,
          latestSemester,
          moduleLatest,
          literals,
          slots
        }
      }
    )
    worker.once("message", resolve)
    worker.once("error", reject)
    worker.once("exit", (code) => {
      if (code !== 0)
        reject(new Error(`Offering worker exited with code ${code}`))
    })
  })
}

const counts = await Promise.all(workerShards.map(runOfferingWorker))
const written = counts.reduce((total, count) => total + count, 0)
console.log(
  `[Offering pages] Generated ${written} offering pages (HTML + Markdown) on ${workerCount} threads`
)

if (customOutDir) {
  const commit =
    process.env.WORKERS_CI_COMMIT_SHA ||
    (() => {
      try {
        return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
          encoding: "utf8"
        }).trim()
      } catch {
        return null
      }
    })()
  const offeringPath = (offering) =>
    `/mods/${offering.code}/${offering.year}/${offering.semester}`
  const sampleOffering =
    offerings.find(
      (offering) =>
        offering.year !== latestSemester.year ||
        offering.semester !== latestSemester.semester
    ) ?? offerings[0]
  const cssHref = shell.match(/\/_astro\/app\.[0-9a-f]+\.css/)?.[0] ?? null
  const manifest = {
    commit: commit || null,
    builtAt: new Date().toISOString(),
    latestSemester: `${latestSemester.year}_${latestSemester.semester}`,
    offeringCount: offerings.length,
    samplePath: sampleOffering ? offeringPath(sampleOffering) : null,
    cssHref
  }
  writeFileSync(
    join(outDir, "_archive-manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`
  )
}

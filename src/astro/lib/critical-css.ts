import fs from "node:fs"
import path from "node:path"
import { threadId } from "node:worker_threads"

import { createPageSplitter } from "../../../scripts/split-critical-css.mjs"

// Build only: src/astro/middleware.ts calls this for each prerendered HTML
// page, so the page is written once, already split, instead of written with
// the whole 167 KB stylesheet inlined and rewritten by a second pass. Runs in
// each parallel prerender worker; see scripts/split-critical-css.mjs for what
// the split keeps.

// @astrojs/cloudflare's static output. The bundled prerender code runs from
// dist/server, so resolve from the project root, not this file.
const CLIENT_DIR = path.join(process.cwd(), "dist", "client")

const splitPage = createPageSplitter()
const writtenSheets = new Set<string>()

function writeSheet(href: string, css: string) {
  if (writtenSheets.has(href)) return
  // Several workers can reach the same sheet at once: write a private temp
  // file and rename it, so the file is never seen half-written.
  const target = path.join(CLIENT_DIR, href)
  const temp = `${target}.${process.pid}-${threadId}.tmp`
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(temp, css)
  fs.renameSync(temp, target)
  writtenSheets.add(href)
}

export function splitCriticalCss(html: string): string {
  const result = splitPage(html)
  if (!result) return html
  for (const { href, css } of result.sheets) writeSheet(href, css)
  return result.html
}

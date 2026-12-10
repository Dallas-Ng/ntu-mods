import fs from "node:fs"
import path from "node:path"
import { threadId } from "node:worker_threads"

import { createPageSplitter } from "../../../scripts/split-critical-css.mjs"

// Build only: src/astro/middleware.ts calls this for each prerendered HTML
// page, so the page is written once, already split, instead of written with
// the whole 167 KB stylesheet inlined and rewritten by a second pass. With
// every module page prerendered that pass read and rewrote ~8 GB. Runs in
// each parallel prerender worker; see scripts/split-critical-css.mjs for what
// the split keeps.

// Same output folder as the scripts in scripts/ (build.format "file",
// @astrojs/cloudflare's dist/client).
const ASSETS_DIR = path.join(process.cwd(), "dist", "client", "_astro")

const splitPage = createPageSplitter()
const writtenSheets = new Set<string>()

function writeSheet(hash: string, css: string) {
  if (writtenSheets.has(hash)) return
  fs.mkdirSync(ASSETS_DIR, { recursive: true })
  // Several workers can reach the same sheet at once: write a private temp
  // file and rename it, so the file is never seen half-written.
  const target = path.join(ASSETS_DIR, `app.${hash}.css`)
  const temp = `${target}.${process.pid}-${threadId}.tmp`
  fs.writeFileSync(temp, css)
  fs.renameSync(temp, target)
  writtenSheets.add(hash)
}

export function splitCriticalCss(html: string): string {
  const result = splitPage(html)
  if (!result) return html
  for (const { hash, css } of result.sheets) writeSheet(hash, css)
  return result.html
}

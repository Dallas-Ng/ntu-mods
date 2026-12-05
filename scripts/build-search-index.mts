/**
 * Builds the lazy search file: code -> [title, description] for the semester
 * `/mods` is showing. Kept apart from modules.json because the MCP server holds
 * that file in memory and does not need the descriptions, while the client
 * fetches this one only on the first non-code search.
 */

import fs from "node:fs/promises"
import fsSync from "node:fs"
import path from "node:path"

import * as json from "../src/lib/server/db/json-source.ts"

const ROOT = path.join(import.meta.dirname, "..")
const SRC_DATA = path.join(ROOT, "src/data/api")
const PUBLIC_DATA = path.join(ROOT, "public/data/api")

interface SearchIndex {
  semester: string
  modules: Record<string, [title: string, description: string]>
}

/** Title and description for every module in `sem`, description "" if absent. */
function buildSearchIndex(sem: string): SearchIndex {
  const metadataPath = path.join(SRC_DATA, "metadata", `${sem}.json`)
  const metadata = JSON.parse(
    fsSync.readFileSync(metadataPath, "utf-8")
  ) as Record<string, { title: string; description?: string }>

  const modules: SearchIndex["modules"] = {}
  for (const code of Object.keys(metadata).sort()) {
    const entry = metadata[code]
    modules[code] = [entry.title, entry.description ?? ""]
  }

  return { semester: sem, modules }
}

async function main() {
  const [latest] = json.semestersWithOfferings()
  if (!latest) throw new Error("No semester in src/data/api has any offerings")

  const index = buildSearchIndex(latest.sem)
  const dir = path.join(PUBLIC_DATA, "search")
  await fs.mkdir(dir, { recursive: true })

  const file = path.join(dir, `${latest.sem}.json`)
  const body = JSON.stringify(index)
  await fs.writeFile(file, body)

  const kb = (Buffer.byteLength(body) / 1024).toFixed(0)
  console.log(
    `Wrote ${path.relative(ROOT, file)} (${Object.keys(index.modules).length} modules, ${kb} KB)`
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

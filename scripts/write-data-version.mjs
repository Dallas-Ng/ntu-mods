import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const DATA_DIR = path.join(ROOT, "src/data/api")
const OUTPUT = path.join(ROOT, "dist/client/data-version.json")

async function listFiles(dir, prefix = "") {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path.join(dir, entry.name), relative)))
    } else if (entry.isFile()) {
      files.push(relative)
    }
  }
  return files
}

const files = (await listFiles(DATA_DIR)).sort()
const hash = crypto.createHash("sha256")
for (const relative of files) {
  hash.update(relative)
  hash.update(await fs.readFile(path.join(DATA_DIR, relative)))
}
const version = hash.digest("hex")

await fs.mkdir(path.dirname(OUTPUT), { recursive: true })
await fs.writeFile(OUTPUT, JSON.stringify({ version }) + "\n")
console.log(`[data-version] ${version}`)

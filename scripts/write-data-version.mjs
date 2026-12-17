import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { hashDir } from "./hash-dir.mjs"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const DATA_DIR = path.join(ROOT, "src/data/api")
const OUTPUT = path.join(ROOT, "dist/client/data-version.json")

const version = await hashDir(DATA_DIR)

await fs.mkdir(path.dirname(OUTPUT), { recursive: true })
await fs.writeFile(OUTPUT, JSON.stringify({ version }) + "\n")
console.log(`[data-version] ${version}`)

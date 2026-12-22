import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = path.resolve(__dirname, "../..")
const PAGES_DIR = path.join(ROOT, "src/astro/pages")

const FORBIDDEN_IMPORTS = new Set([
  "node:fs",
  "node:fs/promises",
  "fs",
  "fs/promises",
  "@/lib/server/db/repo",
  "@/lib/server/db/json-source"
])

function pageFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...pageFiles(abs))
    else if (entry.isFile() && /\.(ts|astro)$/.test(entry.name)) found.push(abs)
  }
  return found.sort()
}

function importSpecifiers(source: string): string[] {
  const specifiers: string[] = []
  for (const match of source.matchAll(
    /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(["'])([^"']+)\1/g
  )) {
    specifiers.push(match[2])
  }
  return specifiers
}

const onDemandRoutes = pageFiles(PAGES_DIR).filter((file) =>
  /\bexport\s+const\s+prerender\s*=\s*false\b/.test(readFileSync(file, "utf8"))
)

describe("runtime boundaries", () => {
  it("finds the on-demand routes", () => {
    expect(onDemandRoutes.length).toBeGreaterThanOrEqual(10)
  })

  it("keeps on-demand routes free of filesystem and build-time data readers", () => {
    const violations: string[] = []
    for (const file of onDemandRoutes) {
      const source = readFileSync(file, "utf8")
      for (const specifier of importSpecifiers(source)) {
        const forbidden =
          FORBIDDEN_IMPORTS.has(specifier) ||
          (specifier.startsWith(".") &&
            (/db\/repo/.test(specifier) || specifier.includes("json-source")))
        if (forbidden) {
          violations.push(`${path.relative(ROOT, file)} imports ${specifier}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})

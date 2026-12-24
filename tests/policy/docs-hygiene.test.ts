import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = process.cwd()

// Plan, archive and proposal docs belong in a PR description or an issue, not
// the repo. Top-level `archive/` is the Cloudflare Worker for historical
// offering snapshots, so it is deliberately not in this list.
const BLOCKED_DOC_DIRS = [
  "docs/plans",
  "docs/archive",
  "docs/proposals",
  "plans",
  ".plans",
  ".claude/plans",
  "pr-screenshots"
]

const SKIP_DIRS = new Set([
  ".git",
  ".astro",
  ".blood",
  ".wrangler",
  "coverage",
  "dist",
  "node_modules",
  "playwright-report",
  "test-results"
])

function filesUnder(rel: string): string[] {
  const abs = path.join(ROOT, rel)
  if (!existsSync(abs)) return []
  if (!statSync(abs).isDirectory()) return [rel]
  const found: string[] = []
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const child = `${rel}/${entry.name}`
    if (entry.isDirectory()) found.push(...filesUnder(child))
    else found.push(child)
  }
  return found
}

function walk(relDir: string, match: (name: string) => boolean): string[] {
  const absDir = path.join(ROOT, relDir)
  if (!existsSync(absDir) || !statSync(absDir).isDirectory()) return []
  const found: string[] = []
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    const rel = relDir === "." ? entry.name : `${relDir}/${entry.name}`
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !rel.startsWith("content/"))
        found.push(...walk(rel, match))
    } else if (entry.isFile() && match(entry.name)) {
      found.push(rel)
    }
  }
  return found
}

function markdownFiles(): string[] {
  const files = new Set<string>()
  for (const name of walk(".", (n) => n.endsWith(".md"))) files.add(name)
  return [...files].sort()
}

// Blank out fenced code blocks and inline code so examples do not count as
// real links or line references.
function stripCode(text: string): string {
  let inFence = false
  const lines = text.split("\n").map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      return ""
    }
    return inFence ? "" : line
  })
  return lines.join("\n").replace(/`+[^`\n]*`+/g, "")
}

const isExternal = (target: string) =>
  /^[a-z][a-z0-9+.-]*:/i.test(target) ||
  target.startsWith("//") ||
  target.startsWith("#")

function markdownLinks(text: string): { target: string; line: number }[] {
  const cleaned = stripCode(text)
  const links: { target: string; line: number }[] = []
  const lines = cleaned.split("\n")
  const linkRe = /\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g
  lines.forEach((line, i) => {
    for (const match of line.matchAll(linkRe)) {
      links.push({ target: match[1], line: i + 1 })
    }
  })
  return links
}

const lineCount = (text: string) =>
  text.replace(/\r?\n$/, "").split(/\r?\n/).length

describe("docs hygiene", () => {
  it("blocks tracked plan and archive doc folders", () => {
    for (const dir of BLOCKED_DOC_DIRS) {
      expect(
        filesUnder(dir),
        `${dir} is a plan/archive folder and must not contain tracked files`
      ).toEqual([])
    }
  })

  it("links only to existing relative files", () => {
    for (const file of markdownFiles()) {
      const abs = path.join(ROOT, file)
      const text = readFileSync(abs, "utf8")
      for (const { target, line } of markdownLinks(text)) {
        if (isExternal(target)) continue
        const withoutFragment = target.replace(/[?#].*$/, "")
        if (!withoutFragment) continue
        const rootRelative = target.startsWith("/")
        const clean = withoutFragment.replace(/^\//, "")
        const resolved = rootRelative
          ? path.resolve(ROOT, clean)
          : path.resolve(path.dirname(abs), clean)
        expect(
          existsSync(resolved),
          `${file}:${line} links to missing ${target}`
        ).toBe(true)
      }
    }
  })

  it("never points code or config at a doc that does not exist", () => {
    const self = "tests/policy/docs-hygiene.test.ts"
    const code = /\.(?:[cm]?[jt]sx?|astro|css|sql|py|ya?ml|jsonc|toml|sh)$/
    const files = [".github", ".claude", "."].flatMap((dir) =>
      walk(
        dir,
        (name) => code.test(name) || name === "PULL_REQUEST_TEMPLATE.md"
      )
    )
    const dangling = [...new Set(files)].flatMap((file) => {
      if (file === self) return []
      const text = readFileSync(path.join(ROOT, file), "utf8")
      return [
        ...text.matchAll(
          /(?<![\w./-])(?:docs\/[\w/-]+|(?:src|db|scraper)\/README)\.md\b/g
        )
      ]
        .filter(([target]) => !existsSync(path.join(ROOT, target)))
        .map(([target]) => `${file} -> ${target}`)
    })
    expect(dangling, "Remove or repoint these references").toEqual([])
  })

  it("keeps explicit line references within the target file", () => {
    for (const file of markdownFiles()) {
      const abs = path.join(ROOT, file)
      const cleaned = stripCode(readFileSync(abs, "utf8"))
      const refs: { target: string; line: number; refLine: number }[] = []
      const lines = cleaned.split("\n")
      lines.forEach((text, i) => {
        // [docs/design.md](docs/design.md) line 151
        for (const match of text.matchAll(
          /\]\(([^)\s]+\.md)\)\s*line\s+(\d+)/g
        )) {
          refs.push({
            target: match[1],
            line: Number(match[2]),
            refLine: i + 1
          })
        }
        // `docs/design.md` line 151
        for (const match of text.matchAll(/`([^`]+\.md)`\s*line\s+(\d+)/g)) {
          refs.push({
            target: match[1],
            line: Number(match[2]),
            refLine: i + 1
          })
        }
        // docs/design.md#151 or docs/design.md#L151
        for (const match of text.matchAll(
          /([A-Za-z0-9_./-]+\.md)#L?(\d+)\b/g
        )) {
          refs.push({
            target: match[1],
            line: Number(match[2]),
            refLine: i + 1
          })
        }
      })

      for (const { target, line, refLine } of refs) {
        const clean = target.replace(/^\//, "")
        const candidates = [
          path.resolve(ROOT, clean),
          path.resolve(path.dirname(abs), clean)
        ]
        const targetAbs = candidates.find((candidate) => existsSync(candidate))
        expect(
          targetAbs,
          `${file}:${refLine} references missing ${target}`
        ).toBeDefined()
        if (!targetAbs) continue
        const total = lineCount(readFileSync(targetAbs, "utf8"))
        expect(
          line >= 1 && line <= total,
          `${file}:${refLine} references ${target} line ${line}, but it has ${total}`
        ).toBe(true)
      }
    }
  })

  it("links every top-level docs page from AGENTS.md", () => {
    const docsDir = path.join(ROOT, "docs")
    if (!existsSync(docsDir)) return
    const docs = readdirSync(docsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => `docs/${entry.name}`)

    const linked = new Set<string>()
    const abs = path.join(ROOT, "AGENTS.md")
    if (existsSync(abs)) {
      for (const { target } of markdownLinks(readFileSync(abs, "utf8"))) {
        if (isExternal(target)) continue
        const clean = target.replace(/[?#].*$/, "").replace(/^\//, "")
        if (!clean) continue
        linked.add(path.relative(ROOT, path.resolve(ROOT, clean)))
      }
    }

    for (const doc of docs) {
      expect(linked.has(doc), `${doc} is not linked from AGENTS.md`).toBe(true)
    }
  })
})

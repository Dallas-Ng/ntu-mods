// Splits the single large Tailwind <style> block that `astro build` inlines
// into every prerendered page (`build.inlineStylesheets: "always"` in
// astro.config.mjs) into per-page critical CSS plus one shared, cacheable
// stylesheet:
//
//   <style>…only the rules this page uses…</style>
//   <link rel="stylesheet" href="/_astro/app.<hash>.css" media="print"
//         onload="this.media='all'">
//   <noscript><link rel="stylesheet" href="/_astro/app.<hash>.css"></noscript>
//
// The `media="print"` swap is the no-JS-safe async CSS pattern: the sheet
// downloads without blocking render and is applied the moment it lands, while
// <noscript> covers browsers that never run the onload. Because the deferred
// sheet is the full original CSS, any rule this splitter leaves out arrives
// moments later and self-heals instead of staying broken.
//
// Everything the parser keeps is deliberately conservative: the reset, theme
// variables and colours (`@layer properties`, `@layer theme`, `@layer base`),
// fonts, keyframes and `@property` declarations always ship inline, so light
// and dark mode paint correctly on the first frame.
//
// Runs from the `build` script, right after `astro build`.

import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { gzipSync } from "node:zlib"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(__dirname, "..")
const CLIENT_DIR = path.join(ROOT, "dist", "client")
const ASSET_URL_PREFIX = "/_astro"
// Smaller stylesheets (the @font-face block, Astro's astro-island chip) are
// left inlined: deferring them would cost a request and save nothing.
const MIN_SHARED_CSS_BYTES = 50_000

// ---------------------------------------------------------------- CSS parse

// At-rules whose contents must never be filtered: a font, animation or custom
// property can be referenced from a declaration, not from a class attribute.
const PRESERVED_AT_RULES = new Set([
  "charset",
  "import",
  "namespace",
  "font-face",
  "property",
  "page",
  "counter-style",
  "font-feature-values",
  "font-palette-values",
  "custom-media",
  "custom-selector",
  "view-transition",
  "position-try",
  "color-profile"
])

// Wrappers that only group rules: filter their children, then drop the
// wrapper if nothing survived.
const RECURSIVE_AT_RULES = new Set([
  "media",
  "supports",
  "container",
  "layer",
  "scope",
  "starting-style",
  "document"
])

// Cascade layers whose declarations define what the page looks like before
// any utility class applies: variables, colours, resets. Always inline.
const PRESERVED_LAYERS = new Set(["properties", "theme", "base"])

const KEYFRAMES_RE = /^(?:-\w+-)?keyframes$/

const isSpace = (char) =>
  char === " " || char === "\n" || char === "\r" || char === "\t" || char === "\f"

const isNameChar = (char) =>
  char === "_" ||
  char === "-" ||
  (char >= "a" && char <= "z") ||
  (char >= "A" && char <= "Z") ||
  (char >= "0" && char <= "9") ||
  char.charCodeAt(0) > 0x7f

// Skip a quoted string; `start` points at the opening quote. Returns the index
// just past the closing quote (or `end` if the string is unterminated).
function skipString(css, start, end) {
  const quote = css[start]
  let index = start + 1
  while (index < end) {
    if (css[index] === "\\") {
      index += 2
      continue
    }
    if (css[index] === quote) return index + 1
    index += 1
  }
  return end
}

// Scan from `start` to the first `{`, `;` or `}` that is not inside a string,
// comment, `(...)` or `[...]`. Returns the trimmed prelude and where it ended.
function scanPrelude(css, start, end) {
  let index = start
  let parens = 0
  let brackets = 0
  while (index < end) {
    const char = css[index]
    if (char === "\\") {
      index += 2
      continue
    }
    if (char === "/" && css[index + 1] === "*") {
      const close = css.indexOf("*/", index + 2)
      index = close === -1 ? end : close + 2
      continue
    }
    if (char === '"' || char === "'") {
      index = skipString(css, index, end)
      continue
    }
    if (char === "(") {
      parens += 1
      index += 1
      continue
    }
    if (char === ")") {
      if (parens > 0) parens -= 1
      index += 1
      continue
    }
    if (char === "[") {
      brackets += 1
      index += 1
      continue
    }
    if (char === "]") {
      if (brackets > 0) brackets -= 1
      index += 1
      continue
    }
    if (parens === 0 && brackets === 0 && (char === "{" || char === ";" || char === "}")) {
      return { text: css.slice(start, index).trim(), stop: char, index }
    }
    index += 1
  }
  return { text: css.slice(start, end).trim(), stop: "", index: end }
}

// `open` points at `{`. Returns the index of the matching `}` (or `end - 1`).
function findBlockEnd(css, open, end) {
  let depth = 0
  let index = open
  while (index < end) {
    const char = css[index]
    if (char === "\\") {
      index += 2
      continue
    }
    if (char === "/" && css[index + 1] === "*") {
      const close = css.indexOf("*/", index + 2)
      index = close === -1 ? end : close + 2
      continue
    }
    if (char === '"' || char === "'") {
      index = skipString(css, index, end)
      continue
    }
    if (char === "{") {
      depth += 1
      index += 1
      continue
    }
    if (char === "}") {
      depth -= 1
      if (depth === 0) return index
      index += 1
      continue
    }
    index += 1
  }
  return end - 1
}

function parseCssList(css, start, end) {
  const nodes = []
  let index = start
  while (index < end) {
    const char = css[index]
    if (isSpace(char)) {
      index += 1
      continue
    }
    if (char === ";" || char === "}") {
      index += 1
      continue
    }
    if (char === "/" && css[index + 1] === "*") {
      const close = css.indexOf("*/", index + 2)
      const stop = close === -1 ? end : close + 2
      nodes.push({ type: "comment", raw: css.slice(index, stop) })
      index = stop
      continue
    }

    const from = index
    const scan = scanPrelude(css, index, end)
    if (scan.stop === "{") {
      const close = findBlockEnd(css, scan.index, end)
      if (css[from] === "@") {
        const match = /^@([\w-]+)/.exec(scan.text)
        const name = match ? match[1].toLowerCase() : ""
        const prelude = match ? scan.text.slice(match[0].length).trim() : ""
        nodes.push({
          type: "atrule",
          name,
          prelude,
          raw: css.slice(from, close + 1),
          children: parseCssList(css, scan.index + 1, close)
        })
      } else {
        nodes.push({
          type: "rule",
          selector: scan.text,
          body: css.slice(scan.index + 1, close),
          raw: css.slice(from, close + 1)
        })
      }
      index = close + 1
      continue
    }

    const raw = css.slice(from, scan.stop === ";" ? scan.index + 1 : scan.index)
    if (raw.trim()) nodes.push({ type: "statement", raw: raw.trim() })
    index = scan.stop === ";" ? scan.index + 1 : scan.index
    if (scan.stop === "}") index += 1
  }
  return nodes
}

/**
 * Parse CSS into a flat list of comment / statement / rule / at-rule nodes.
 * At-rules with a block carry their children, so `@media`, `@supports`,
 * `@layer` and `@container` nest. Rule bodies stay raw: a rule is filtered or
 * dropped as a whole, and its declarations are never inspected.
 *
 * @param {string} css
 * @returns {Array<object>}
 */
export function parseCssNodes(css) {
  return parseCssList(css, 0, css.length)
}

// ---------------------------------------------------------------- selectors

// Read a class name starting just after `.`, unescaping CSS escapes.
// `\:` → `:`, `\/` → `/`, `\[` → `[`, `\32 ` → `2`.
function readClassName(selector, start) {
  let value = ""
  let index = start
  while (index < selector.length) {
    const char = selector[index]
    if (char === "\\") {
      const next = selector[index + 1]
      if (next === undefined) break
      if (/[0-9a-fA-F]/.test(next)) {
        let hex = ""
        index += 1
        while (index < selector.length && hex.length < 6 && /[0-9a-fA-F]/.test(selector[index])) {
          hex += selector[index]
          index += 1
        }
        if (selector[index] === " " || selector[index] === "\t" || selector[index] === "\n") index += 1
        value += String.fromCodePoint(parseInt(hex, 16))
        continue
      }
      if (next === "\n") {
        index += 2
        continue
      }
      value += next
      index += 2
      continue
    }
    if (!isNameChar(char)) break
    value += char
    index += 1
  }
  return { value, end: index }
}

// True when the `(` at `open` closes a `:not(`. Classes inside a negation are
// treated as always allowed: `.a:not(.unused)` still matches `.a`, so dropping
// it because `.unused` is absent from this page would change the rendering.
function isNegationOpen(selector, open) {
  let index = open - 1
  while (index >= 0 && isSpace(selector[index])) index -= 1
  let end = index + 1
  while (index >= 0 && /[a-zA-Z]/.test(selector[index])) index -= 1
  return selector.slice(index + 1, end).toLowerCase() === "not"
}

function skipAttributeSelector(selector, start) {
  let index = start + 1
  let depth = 1
  while (index < selector.length) {
    const char = selector[index]
    if (char === "\\") {
      index += 2
      continue
    }
    if (char === '"' || char === "'") {
      index = skipString(selector, index, selector.length)
      continue
    }
    if (char === "[") depth += 1
    if (char === "]") {
      depth -= 1
      if (depth === 0) return index + 1
    }
    index += 1
  }
  return selector.length
}

// Every `.className` in a complex selector, with whether it sits in a negation.
function extractSelectorClasses(selector) {
  const found = []
  const parens = []
  let index = 0
  while (index < selector.length) {
    const char = selector[index]
    if (char === "\\") {
      index += 2
      continue
    }
    if (char === "/" && selector[index + 1] === "*") {
      const close = selector.indexOf("*/", index + 2)
      index = close === -1 ? selector.length : close + 2
      continue
    }
    if (char === '"' || char === "'") {
      index = skipString(selector, index, selector.length)
      continue
    }
    if (char === "[") {
      index = skipAttributeSelector(selector, index)
      continue
    }
    if (char === "(") {
      parens.push(isNegationOpen(selector, index))
      index += 1
      continue
    }
    if (char === ")") {
      parens.pop()
      index += 1
      continue
    }
    if (char === ".") {
      const { value, end } = readClassName(selector, index + 1)
      if (value) {
        found.push({ name: value, negated: parens.includes(true) })
        index = end
        continue
      }
    }
    index += 1
  }
  return found
}

// Split a selector list on commas that are not inside `()` / `[]` / a string.
function splitSelectorList(selector) {
  const parts = []
  let depth = 0
  let start = 0
  let index = 0
  while (index < selector.length) {
    const char = selector[index]
    if (char === "\\") {
      index += 2
      continue
    }
    if (char === "/" && selector[index + 1] === "*") {
      const close = selector.indexOf("*/", index + 2)
      index = close === -1 ? selector.length : close + 2
      continue
    }
    if (char === '"' || char === "'") {
      index = skipString(selector, index, selector.length)
      continue
    }
    if (char === "(" || char === "[") depth += 1
    else if (char === ")" || char === "]") {
      if (depth > 0) depth -= 1
    } else if (char === "," && depth === 0) {
      parts.push(selector.slice(start, index))
      start = index + 1
    }
    index += 1
  }
  parts.push(selector.slice(start))
  return parts
}

// Classes that page scripts add after the HTML is parsed, so the class scan
// cannot see them, but that can apply before the deferred sheet arrives:
//
// - `dark`: set on <html> before paint; the whole dark palette hangs off it.
// - `shadow`: Navbar.astro toggles it on <header> once the page scrolls, which
//   is immediate when a reload restores the scroll position.
// - `rotate-180`: the timetable page's sheet toggle chevron.
// - `image-lightbox*`: the article screenshot lightbox (article-lightbox.ts),
//   built on the first click, which can beat the sheet on a slow connection.
//
// Add a class here whenever a script toggles one on markup in the first view.
export const ALWAYS_USED_CLASSES = new Set([
  "dark",
  "shadow",
  "rotate-180",
  "image-lightbox",
  "image-lightbox__close",
  "image-lightbox__image",
  "image-lightbox__image--zoomed"
])

function isSelectorUsed(selector, classes) {
  const tokens = extractSelectorClasses(selector)
  if (tokens.length === 0) return true
  for (const token of tokens) {
    if (ALWAYS_USED_CLASSES.has(token.name)) continue
    if (token.negated) continue
    if (!classes.has(token.name)) return false
  }
  return true
}

function filterSelectorList(selector, classes) {
  const kept = splitSelectorList(selector)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && isSelectorUsed(part, classes))
  return kept.join(",")
}

// ---------------------------------------------------------------- filtering

function atRuleDisposition(node) {
  if (PRESERVED_AT_RULES.has(node.name) || KEYFRAMES_RE.test(node.name)) return "keep"
  // A block with no statements at all (`@media print{}`) carries nothing; a
  // statement such as `@import "x";` has no `children` at all and is kept.
  if (node.children === undefined) return "keep"
  if (node.children.length === 0) return RECURSIVE_AT_RULES.has(node.name) ? "drop" : "keep"
  if (node.name === "layer") {
    const names = node.prelude
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean)
    if (names.some((name) => PRESERVED_LAYERS.has(name))) return "keep"
    return "recurse"
  }
  if (RECURSIVE_AT_RULES.has(node.name)) return "recurse"
  // Unknown at-rule with a block: keep verbatim rather than guess.
  return "keep"
}

function filterNodes(nodes, classes) {
  const out = []
  for (const node of nodes) {
    if (node.type === "comment" || node.type === "statement") {
      out.push(node)
      continue
    }
    if (node.type === "rule") {
      const selector = filterSelectorList(node.selector, classes)
      if (selector) out.push({ type: "rule", selector, body: node.body })
      continue
    }
    const disposition = atRuleDisposition(node)
    if (disposition === "keep") {
      out.push({ type: "raw", raw: node.raw })
      continue
    }
    if (disposition === "drop") continue
    const children = filterNodes(node.children, classes)
    if (children.length === 0) continue
    out.push({ type: "atrule", name: node.name, prelude: node.prelude, children })
  }
  return out
}

function stringifyNodes(nodes) {
  let out = ""
  for (const node of nodes) {
    if (node.type === "comment" || node.type === "statement" || node.type === "raw") {
      out += node.raw
    } else if (node.type === "rule") {
      out += `${node.selector}{${node.body}}`
    } else {
      out += `@${node.name}${node.prelude ? ` ${node.prelude}` : ""}{${stringifyNodes(node.children)}}`
    }
  }
  return out
}

function filterTree(tree, classes) {
  return stringifyNodes(filterNodes(tree, classes))
}

/**
 * Keep only the CSS rules whose class selectors are all present in `classes`.
 * Rules with no class selectors (`:root`, `body`, `[data-*]`) always survive,
 * as do the safety-critical at-rules listed at the top of this file.
 *
 * @param {string} css
 * @param {Set<string>} classes
 * @returns {string}
 */
export function filterCssForClasses(css, classes) {
  return filterTree(parseCssNodes(css), classes)
}

// ---------------------------------------------------------------- HTML scan

function decodeEntities(value) {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
    const lower = code.toLowerCase()
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16))
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10))
    switch (lower) {
      case "amp":
        return "&"
      case "lt":
        return "<"
      case "gt":
        return ">"
      case "quot":
        return '"'
      case "apos":
        return "'"
      default:
        return match
    }
  })
}

/**
 * Locate raw-text HTML elements (`<style>` / `<script>`) with a single linear
 * scan rather than a tag-stripping regex. Handles arbitrary whitespace or
 * trailing attributes on end tags (such as `</script\t\n bar>`).
 *
 * @param {string} html
 * @param {readonly string[]} tagNames Lowercase tag names to match.
 * @returns {Array<{ start: number, innerStart: number, innerEnd: number, end: number }>}
 */
function findRawTextElements(html, tagNames) {
  const lower = html.toLowerCase()
  const ranges = []
  let cursor = 0

  while (cursor < lower.length) {
    const open = lower.indexOf("<", cursor)
    if (open === -1) break

    let matchedTag = null
    for (const tag of tagNames) {
      if (!lower.startsWith(tag, open + 1)) continue
      const boundary = lower[open + 1 + tag.length]
      if (
        boundary === ">" ||
        boundary === "/" ||
        boundary === " " ||
        boundary === "\t" ||
        boundary === "\n" ||
        boundary === "\r" ||
        boundary === "\f"
      ) {
        matchedTag = tag
        break
      }
    }

    if (!matchedTag) {
      cursor = open + 1
      continue
    }

    const openEnd = lower.indexOf(">", open + 1 + matchedTag.length)
    if (openEnd === -1) break

    const closePrefix = `</${matchedTag}`
    let search = openEnd + 1
    let closeStart = -1
    let closeEnd = -1

    while (search < lower.length) {
      const idx = lower.indexOf(closePrefix, search)
      if (idx === -1) break
      const after = lower[idx + closePrefix.length]
      if (
        after === ">" ||
        after === "/" ||
        after === " " ||
        after === "\t" ||
        after === "\n" ||
        after === "\r" ||
        after === "\f"
      ) {
        const gt = lower.indexOf(">", idx + closePrefix.length)
        if (gt !== -1) {
          closeStart = idx
          closeEnd = gt + 1
          break
        }
      }
      search = idx + closePrefix.length
    }

    if (closeStart === -1) {
      ranges.push({
        start: open,
        innerStart: openEnd + 1,
        innerEnd: html.length,
        end: html.length
      })
      break
    }

    ranges.push({
      start: open,
      innerStart: openEnd + 1,
      innerEnd: closeStart,
      end: closeEnd
    })
    cursor = closeEnd
  }

  return ranges
}

/**
 * Collect every class token from `class="..."` / `class='...'` attributes in
 * the initial HTML, skipping `<style>` and `<script>` contents (a stylesheet is
 * full of class selectors, and inline scripts are not first-paint markup).
 *
 * @param {string} html
 * @returns {Set<string>}
 */
export function extractHtmlClasses(html) {
  const skipped = findRawTextElements(html, ["style", "script"])
  const chunks = []
  let pos = 0
  for (const range of skipped) {
    if (range.start > pos) chunks.push(html.slice(pos, range.start))
    pos = range.end
  }
  if (pos < html.length) chunks.push(html.slice(pos))

  const classes = new Set()
  const attr = /(?:^|[\s"'/])class\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
  for (const chunk of chunks) {
    attr.lastIndex = 0
    let match
    while ((match = attr.exec(chunk))) {
      const value = decodeEntities(match[1] ?? match[2] ?? "")
      for (const token of value.split(/\s+/)) {
        if (token) classes.add(token)
      }
    }
  }
  return classes
}

// ---------------------------------------------------------------- build step

function shortHash(css) {
  return createHash("sha256").update(css).digest("hex").slice(0, 8)
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`
}

function formatGzip(css) {
  return formatKb(gzipSync(css, { level: 9 }).length)
}

async function findHtmlFiles(dir) {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name))
}

// HTML that already points at a deferred app.<hash>.css was split by an
// earlier run (or a stale dist); leave it alone rather than split its own
// critical CSS a second time.
const ALREADY_SPLIT_RE = /\/_astro\/app\.[0-9a-f]{8}\.css/

export async function splitCriticalCss({
  clientDir = CLIENT_DIR,
  minSharedBytes = MIN_SHARED_CSS_BYTES,
  log = true
} = {}) {
  const startedAt = Date.now()
  const htmlFiles = await findHtmlFiles(clientDir)
  const writtenSheets = new Map()
  const treeCache = new Map()
  const criticalSizes = []
  const criticalGzipSizes = []
  let pagesProcessed = 0
  let sharedBlocks = 0

  for (const file of htmlFiles) {
    const original = await fs.readFile(file, "utf8")
    if (ALREADY_SPLIT_RE.test(original)) continue

    let changed = false
    let pageCritical = 0
    let pageCriticalGzip = 0
    const classes = extractHtmlClasses(original)

    const styleRanges = findRawTextElements(original, ["style"])
    const parts = []
    let lastPos = 0

    for (const range of styleRanges) {
      const inner = original.slice(range.innerStart, range.innerEnd)
      if (inner.length <= minSharedBytes || !inner.includes("tailwindcss"))
        continue

      changed = true
      sharedBlocks += 1

      const hash = shortHash(inner)
      writtenSheets.set(hash, inner)
      if (!treeCache.has(hash)) treeCache.set(hash, parseCssNodes(inner))

      const criticalCss = filterTree(treeCache.get(hash), classes)
      pageCritical += criticalCss.length
      pageCriticalGzip += gzipSync(criticalCss, { level: 9 }).length
      const href = `${ASSET_URL_PREFIX}/app.${hash}.css`
      parts.push(
        original.slice(lastPos, range.start),
        `<style>${criticalCss}</style>`,
        `<link rel="stylesheet" href="${href}" media="print" onload="this.media='all'">`,
        `<noscript><link rel="stylesheet" href="${href}"></noscript>`
      )
      lastPos = range.end
    }

    if (!changed) continue
    parts.push(original.slice(lastPos))
    const updated = parts.join("")

    await fs.writeFile(file, updated)
    pagesProcessed += 1
    criticalSizes.push(pageCritical)
    criticalGzipSizes.push(pageCriticalGzip)
  }

  const assetsDir = path.join(clientDir, ASSET_URL_PREFIX.slice(1))
  await fs.mkdir(assetsDir, { recursive: true })
  for (const [hash, css] of writtenSheets) {
    await fs.writeFile(path.join(assetsDir, `app.${hash}.css`), css)
  }

  const totalCritical = criticalSizes.reduce((sum, size) => sum + size, 0)
  const averageCritical = criticalSizes.length > 0 ? totalCritical / criticalSizes.length : 0
  const totalCriticalGzip = criticalGzipSizes.reduce((sum, size) => sum + size, 0)
  const averageCriticalGzip = criticalGzipSizes.length > 0 ? totalCriticalGzip / criticalGzipSizes.length : 0
  const fullCss = [...writtenSheets.values()].sort((a, b) => b.length - a.length)[0] ?? ""
  const elapsed = Date.now() - startedAt

  if (log && pagesProcessed === 0) {
    console.warn(
      "[critical-css] No page had a large inlined Tailwind <style> block; nothing to split"
    )
  }
  if (log) {
    console.log(
      `[critical-css] ${pagesProcessed} pages, ${writtenSheets.size} sheet(s), ` +
        `full CSS ${formatKb(fullCss.length)} (${formatGzip(fullCss)} gzip), ` +
        `avg critical ${formatKb(averageCritical)} (${formatKb(averageCriticalGzip)} gzip), ` +
        `${elapsed} ms`
    )
  }

  return {
    pagesProcessed,
    sharedBlocks,
    sheets: writtenSheets.size,
    fullCssBytes: fullCss.length,
    averageCriticalBytes: averageCritical,
    averageCriticalGzipBytes: averageCriticalGzip,
    elapsedMs: elapsed
  }
}

const isCli = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (isCli) {
  splitCriticalCss().catch((error) => {
    console.error("[critical-css] Failed:", error)
    process.exitCode = 1
  })
}

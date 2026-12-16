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
// Runs inside `astro build`: src/astro/middleware.ts hands each prerendered
// page to src/astro/lib/critical-css.ts, which splits it before Astro writes
// it, so no page is written twice.

import { createHash } from "node:crypto"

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
 * @returns {object[]}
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
  if (!value.includes("&")) return value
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

// Case-insensitive regexes find the open and close tags without copying the
// page into lowercase: five times faster on a module page, which matters when
// every page goes through this during prerender. Compile them once per tag set
// instead of rebuilding three regexes and a Map on every page.
const RAW_TEXT_BOUNDARY = "(?=[>/ \\t\\n\\r\\f])"
const rawTextRegexCache = new Map()

function isRawTextBoundary(code) {
  return (
    code === 62 || // >
    code === 47 || // /
    code === 32 || // space
    code === 9 || // \t
    code === 10 || // \n
    code === 13 || // \r
    code === 12 // \f
  )
}

function getRawTextRegexes(tagNames) {
  const key = JSON.stringify(tagNames)
  let regexes = rawTextRegexCache.get(key)
  if (!regexes) {
    regexes = {
      openRe: new RegExp(`<(${tagNames.join("|")})${RAW_TEXT_BOUNDARY}`, "gi")
    }
    rawTextRegexCache.set(key, regexes)
  }
  return regexes
}

/**
 * Locate raw-text HTML elements (`<style>` / `<script>`) with a single linear
 * scan rather than a tag-stripping regex. Handles arbitrary whitespace or
 * trailing attributes on end tags (such as `</script\t\n bar>`).
 *
 * @param {string} html
 * @param {readonly string[]} tagNames Lowercase tag names to match.
 * @returns {{
 *   tag: string
 *   start: number
 *   innerStart: number
 *   innerEnd: number
 *   end: number
 * }[]}
 */
function findRawTextElements(html, tagNames) {
  const ranges = []
  const { openRe } = getRawTextRegexes(tagNames)
  openRe.lastIndex = 0

  let open
  while ((open = openRe.exec(html))) {
    const tag = open[1].toLowerCase()
    const openEnd = html.indexOf(">", open.index + 1 + tag.length)
    if (openEnd === -1) break

    let closeStart = -1
    let closeEnd = -1
    let searchPos = openEnd + 1
    while (true) {
      const idx = html.indexOf("</", searchPos)
      if (idx === -1) break
      const tagEnd = idx + 2 + tag.length
      if (
        tagEnd < html.length &&
        html.slice(idx + 2, tagEnd).toLowerCase() === tag &&
        isRawTextBoundary(html.charCodeAt(tagEnd))
      ) {
        const gt = html.indexOf(">", tagEnd)
        if (gt !== -1) {
          closeStart = idx
          closeEnd = gt + 1
          break
        }
        searchPos = tagEnd
      } else {
        searchPos = idx + 2
      }
    }

    if (closeStart === -1) {
      ranges.push({
        tag,
        start: open.index,
        innerStart: openEnd + 1,
        innerEnd: html.length,
        end: html.length
      })
      break
    }

    ranges.push({
      tag,
      start: open.index,
      innerStart: openEnd + 1,
      innerEnd: closeStart,
      end: closeEnd
    })
    openRe.lastIndex = closeEnd
  }

  return ranges
}

const CLASS_ATTR_RE = /(?:^|[\s"'/])class\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
const CLASS_ATTR_AT_START_RE = /class\s*=\s*(?:"([^"]*)"|'([^']*)')/iy
// Whitespace matched by `/\s/` other than U+0020 SPACE.
const NON_SPACE_WS_RE =
  /[\t\n\v\f\r\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/
const tokenCache = new Map()
const TOKEN_CACHE_LIMIT = 4096

function tokenizeClassValue(value) {
  if (!NON_SPACE_WS_RE.test(value)) {
    if (value.indexOf(" ") === -1) return [value]
    const tokens = []
    let start = 0
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) === 32) {
        if (i > start) tokens.push(value.slice(start, i))
        start = i + 1
      }
    }
    if (start < value.length) tokens.push(value.slice(start))
    return tokens
  }
  const parts = value.split(/\s+/)
  const tokens = []
  for (const part of parts) {
    if (part) tokens.push(part)
  }
  return tokens
}

function addClassTokens(value, classes) {
  if (!value) return
  let tokens = tokenCache.get(value)
  if (tokens === undefined) {
    tokens = tokenizeClassValue(value)
    if (tokenCache.size >= TOKEN_CACHE_LIMIT) tokenCache.clear()
    tokenCache.set(value, tokens)
  }
  for (let i = 0; i < tokens.length; i++) classes.add(tokens[i])
}

/**
 * Collect every class token from `class="..."` / `class='...'` attributes in
 * the initial HTML, skipping `<style>` and `<script>` contents (a stylesheet is
 * full of class selectors, and inline scripts are not first-paint markup).
 *
 * @param {string} html
 * @returns {Set<string>}
 */
export function extractHtmlClasses(
  html,
  skipped = findRawTextElements(html, ["style", "script"])
) {
  const classes = new Set()
  const seenValues = new Set()

  const handleMatch = (match) => {
    const raw = match[1] ?? match[2] ?? ""
    if (seenValues.has(raw)) return
    seenValues.add(raw)
    if (!raw) return
    addClassTokens(decodeEntities(raw), classes)
  }

  const scanSpan = (spanStart, spanEnd) => {
    let searchFrom = spanStart

    // `^` in the original per-chunk regex means the start of each span.
    CLASS_ATTR_AT_START_RE.lastIndex = spanStart
    const first = CLASS_ATTR_AT_START_RE.exec(html)
    if (first && CLASS_ATTR_AT_START_RE.lastIndex <= spanEnd) {
      handleMatch(first)
      searchFrom = CLASS_ATTR_AT_START_RE.lastIndex
    }

    CLASS_ATTR_RE.lastIndex = searchFrom
    let match
    while ((match = CLASS_ATTR_RE.exec(html))) {
      if (match.index >= spanEnd) break
      if (CLASS_ATTR_RE.lastIndex > spanEnd) {
        // The full string would complete this match past the span; in the
        // span-limited slice it fails and the engine resumes one char later.
        CLASS_ATTR_RE.lastIndex = match.index + 1
        continue
      }
      handleMatch(match)
    }
  }

  let pos = 0
  for (const range of skipped) {
    if (range.start > pos) scanSpan(pos, range.start)
    pos = range.end
  }
  if (pos < html.length) scanSpan(pos, html.length)
  return classes
}

// ---------------------------------------------------------------- per page

function shortHash(css) {
  return createHash("sha256").update(css).digest("hex").slice(0, 8)
}

function sameSheetText(html, start, end, css) {
  const n = Math.min(32, css.length)
  for (let i = 0; i < n; i++) {
    if (html.charCodeAt(start + i) !== css.charCodeAt(i)) return false
  }
  for (let i = 1; i <= n; i++) {
    if (html.charCodeAt(end - i) !== css.charCodeAt(css.length - i))
      return false
  }
  return html.startsWith(css, start)
}

/**
 * A function that splits one page's large inlined Tailwind block into critical
 * CSS plus a link to the shared sheet. Returns null when the page has nothing
 * to split. The caller writes each returned sheet to `dist/client` at its
 * `href`.
 *
 * The parsed sheet and each page's filtered CSS are memoised: pages built from
 * the same template use the same classes, so tens of thousands of module pages
 * share a few hundred distinct critical blocks. Keep one splitter per process
 * (or worker thread).
 *
 * @param {{ minSharedBytes?: number }} [options]
 * @returns {(html: string) => null | {
 *   html: string
 *   sheets: { href: string; css: string }[]
 * }}
 */
export function createPageSplitter({
  minSharedBytes = MIN_SHARED_CSS_BYTES
} = {}) {
  const sheetCache = new Map()
  const criticalCache = new Map()
  let lastSheet = null

  return function splitPage(original) {
    // One scan serves both the split (style) and the class scan, which
    // skips style and script contents.
    const rawText = findRawTextElements(original, ["style", "script"])
    let classKey
    const sheets = []
    const parts = []
    let lastPos = 0

    for (const range of rawText) {
      if (range.tag !== "style") continue
      const start = range.innerStart
      const end = range.innerEnd
      if (end - start <= minSharedBytes) continue

      let sheet
      if (
        lastSheet &&
        end - start === lastSheet.len &&
        sameSheetText(original, start, end, lastSheet.css)
      ) {
        sheet = lastSheet
      } else {
        const tailwindAt = original.indexOf("tailwindcss", start)
        if (tailwindAt === -1 || tailwindAt + 11 > end) continue
        const inner = original.slice(start, end)
        sheet = sheetCache.get(inner)
        if (!sheet) {
          const hash = shortHash(inner)
          sheet = {
            hash,
            href: `${ASSET_URL_PREFIX}/app.${hash}.css`,
            tree: parseCssNodes(inner),
            css: inner,
            len: inner.length
          }
          sheetCache.set(inner, sheet)
        }
        lastSheet = sheet
      }
      sheets.push({ href: sheet.href, css: sheet.css })

      classKey ??= [...extractHtmlClasses(original, rawText)].sort().join(" ")
      const cacheKey = `${sheet.hash} ${classKey}`
      let critical = criticalCache.get(cacheKey)
      if (critical === undefined) {
        critical = filterTree(sheet.tree, new Set(classKey.split(" ")))
        criticalCache.set(cacheKey, critical)
      }

      parts.push(
        original.slice(lastPos, range.start),
        `<style>${critical}</style>`,
        `<link rel="stylesheet" href="${sheet.href}" media="print" onload="this.media='all'">`,
        `<noscript><link rel="stylesheet" href="${sheet.href}"></noscript>`
      )
      lastPos = range.end
    }

    if (sheets.length === 0) return null
    parts.push(original.slice(lastPos))
    return { html: parts.join(""), sheets }
  }
}

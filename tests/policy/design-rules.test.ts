import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

const REPO_ROOT = path.resolve(__dirname, "../..")
const SRC_ROOT = path.join(REPO_ROOT, "src")

type RuleId =
  | "text-px"
  | "size-3.5"
  | "placeholder-size"
  | "font-settings"
  | "foreground-opacity"
  | "hover-motion"
  | "window-dialog"
  | "external-link-import"
  | "palette-color"
  | "card-classes"
  | "raw-h1"
  | "clipboard"
  | "raw-table"

const VISUAL_RULES: RuleId[] = [
  "text-px",
  "size-3.5",
  "foreground-opacity",
  "hover-motion",
  "palette-color",
  "card-classes"
]

// docs/design.md: "Exempt everywhere unless a rule says otherwise: the
// timetable grid (and its miniature previews in settings and on /tools), the
// campus map (including the map guide's copies of map controls), the landing
// page's illustrations and display headings, and brand logos in brand-icons.tsx."
const EXEMPT_AREAS: { file: RegExp; rules: RuleId[]; reason: string }[] = [
  {
    file: /^src\/components\/map\//,
    rules: VISUAL_RULES,
    reason: "campus map (docs/design.md exempt area)"
  },
  {
    file: /^src\/astro\/components\/MapGuide\.astro$/,
    rules: VISUAL_RULES,
    reason: "map guide copies map controls (docs/design.md exempt area)"
  },
  {
    file: /^src\/components\/timetable-table\//,
    rules: VISUAL_RULES,
    reason: "timetable grid (docs/design.md exempt area)"
  },
  {
    file: /^src\/components\/landing\/timetable-generation-preview\.tsx$/,
    rules: VISUAL_RULES,
    reason: "landing timetable preview (docs/design.md exempt area)"
  },
  {
    file: /^src\/components\/landing\/landing-showcase\.tsx$/,
    rules: VISUAL_RULES,
    reason: "landing illustration (docs/design.md exempt area)"
  },
  {
    file: /^src\/components\/brand-icons\.tsx$/,
    rules: VISUAL_RULES,
    reason: "brand logos (docs/design.md exempt area)"
  }
]

// Minimal per-rule exceptions for code that is outside the exempt areas.
const ALLOWANCES: {
  rule: RuleId
  file: RegExp
  token: RegExp
  reason: string
}[] = [
  {
    rule: "clipboard",
    file: /^src\/(?:components\/ui\/copy-button\.tsx|components\/map\/maps-page-content\.tsx|components\/timetable\/buttons\/timetable-share-dialog\.tsx|astro\/components\/StaticCode\.astro)$/,
    token: /./,
    reason:
      "CopyButton itself, the two native-share fallbacks, and the script-only copy button for static pages"
  },
  {
    rule: "raw-table",
    file: /^src\/components\/(?:timetable-table\/|settings\/table-settings\.tsx|landing\/timetable-generation-preview\.tsx|timetable\/mode-generation\/timetable-blacklist-editor\.tsx)/,
    token: /./,
    reason: "the timetable grid, its previews and its settings"
  },
  {
    rule: "text-px",
    file: /^src\/components\/new-dot\.tsx$/,
    token: /^text-\[[0-9.]+px\]$/,
    reason:
      "NewBadge sm 10px pill is the off-scale exception in docs/design.md Type"
  },
  {
    rule: "text-px",
    file: /^src\/components\/settings\/appearance-settings\.tsx$/,
    token: /^text-\[10px\]$/,
    reason:
      "miniature timetable preview cells in Appearance (docs/design.md exempt timetable previews)"
  },
  {
    rule: "text-px",
    file: /^src\/components\/tools\/tools-grid\.tsx$/,
    token: /^text-\[10px\]$/,
    reason:
      "miniature timetable preview on the /tools card (docs/design.md exempt timetable previews)"
  },
  {
    rule: "size-3.5",
    file: /^src\/components\/ui\/(?:code-block|checkbox|dropdown-menu|select)\.tsx$/,
    token: /^size-3\.5$/,
    reason:
      "pre-existing size-3.5 in shared base UI primitives (CodeBlock inline-SVG fallback, Checkbox icon, DropdownMenu/Select indicator slots); src edits are out of scope for this policy-test change"
  },
  {
    rule: "size-3.5",
    file: /^src\/components\/tools\/assistant-preview\.tsx$/,
    token: /^size-3\.5$/,
    reason:
      "assistant conversation preview illustration on the landing page and /tools (preview/illustration exception)"
  },
  {
    rule: "size-3.5",
    file: /^src\/components\/landing\/landing-assistant\.tsx$/,
    token: /^size-3\.5$/,
    reason:
      "overlapping assistant brand-logo illustration on the landing page (landing illustration exception)"
  },
  {
    rule: "hover-motion",
    file: /^src\/components\/timetable\/timetable-day-route\.tsx$/,
    token: /^hover:border-foreground\/30$/,
    reason:
      "pre-existing card border hover in timetable day route; src edits are out of scope for this policy-test change"
  },
  {
    rule: "foreground-opacity",
    file: /^src\/components\/developers\/api-explorer\.tsx$/,
    token: /^text-foreground\/80$/,
    reason:
      "pre-existing dark-mode TabsTrigger shade in API explorer; not an exempt area, allowlisted because src edits are out of scope"
  },
  {
    rule: "palette-color",
    file: /^src\/components\/new-dot\.tsx$/,
    token: /yellow-400/,
    reason:
      "NewBadge/PulseDot yellow-400 with black text (docs/design.md Colour exception)"
  },
  {
    rule: "palette-color",
    file: /^(?:src\/components\/banner\.tsx|src\/astro\/layouts\/BaseLayout\.astro)$/,
    token: /yellow-400/,
    reason:
      "Announcement banner yellow-400 with black text (docs/design.md Colour exception)"
  },
  {
    rule: "palette-color",
    file: /^src\/components\/settings\/appearance-settings\.tsx$/,
    token: /(?:slate-(?:400|800|900)|yellow-400)/,
    reason:
      "Light/Dark appearance preview mock uses slate shades, and appearance may use yellow-400 for the NewBadge/pulse (docs/design.md Colour exceptions)"
  },
  {
    rule: "palette-color",
    file: /^src\/components\/tools\/tools-grid\.tsx$/,
    token: /(?:emerald-500|amber-500|rose-500)/,
    reason:
      "static tool-preview miniatures (CGPA chart and miniature timetable) on /tools (docs/design.md exempt previews/illustrations)"
  },
  {
    rule: "palette-color",
    file: /^src\/components\/mods\/mods-favourite-button\.tsx$/,
    token: /rose-500/,
    reason: "favourite heart state colour (docs/design.md Colour exception)"
  },
  {
    rule: "palette-color",
    file: /^src\/components\/mods\/mods-page\.tsx$/,
    token: /rose-500/,
    reason: "favourite heart state colour (docs/design.md Colour exception)"
  },
  {
    rule: "palette-color",
    file: /^src\/components\/timetable\/mode-generation\/timetable-blacklist-editor\.tsx$/,
    token: /amber-400/,
    reason:
      "lunch-constraint cells in the timetable blacklist grid (docs/design.md exempt timetable grid)"
  },
  {
    rule: "card-classes",
    file: /^src\/components\/tools\/assistant-preview\.tsx$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "assistant conversation preview illustration on the landing page and /tools (preview/illustration exception)"
  },
  {
    rule: "card-classes",
    file: /^src\/components\/feedback-card\.tsx$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "pre-existing feedback form panel; src edits are out of scope for this policy-test change"
  },
  {
    rule: "card-classes",
    file: /^src\/components\/mods\/mods-prerequisite-graph\.tsx$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "pre-existing prerequisite graph section panel; src edits are out of scope for this policy-test change"
  },
  {
    rule: "card-classes",
    file: /^src\/components\/mods\/mods-expandable-fields\.tsx$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "pre-existing expandable additional-information panel; src edits are out of scope for this policy-test change"
  },
  {
    rule: "card-classes",
    file: /^src\/astro\/components\/ModsModulePage\.astro$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "pre-existing other-offerings table panel; src edits are out of scope for this policy-test change"
  },
  {
    rule: "card-classes",
    file: /^src\/astro\/pages\/developers\/mcp\.astro$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "pre-existing connector listing card markup; src edits are out of scope for this policy-test change"
  },
  {
    rule: "card-classes",
    file: /^src\/astro\/pages\/developers\/mcp\/tools\.astro$/,
    token: /(?:bg-muted.*rounded-2xl|rounded-2xl.*bg-muted)/,
    reason:
      "pre-existing tool reference section panel; src edits are out of scope for this policy-test change"
  }
]

// Intended cases where an inline tag sits directly against adjacent text across
// a line break, so the rendered page has no space between them.
const INLINE_SPACING_ALLOWANCES: {
  file: RegExp
  pair: RegExp
  reason: string
}[] = []

const isExempt = (rule: RuleId, file: string, token: string) =>
  EXEMPT_AREAS.some(
    (area) => area.rules.includes(rule) && area.file.test(file)
  ) ||
  ALLOWANCES.some(
    (allowance) =>
      allowance.rule === rule &&
      allowance.file.test(file) &&
      allowance.token.test(token)
  )

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(fullPath) : [fullPath]
  })

const sourceFiles = (extensions: readonly string[]) =>
  walk(SRC_ROOT)
    .filter((file) => extensions.includes(path.extname(file)))
    .map((file) => path.relative(REPO_ROOT, file).split(path.sep).join("/"))
    .sort()

const scan = (
  rule: RuleId,
  extensions: readonly string[],
  pattern: RegExp
): string[] => {
  const violations: string[] = []
  for (const file of sourceFiles(extensions)) {
    const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
    content.split(/\r?\n/).forEach((line, index) => {
      for (const match of line.matchAll(pattern)) {
        if (isExempt(rule, file, match[0])) continue
        violations.push(`${file}:${index + 1}: ${match[0]} in ${line.trim()}`)
      }
    })
  }
  return violations
}

const PALETTE_COLOR =
  /(?<![^\s"'`])(?:[^\s"'`]*:)?(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|decoration|divide|shadow|accent|caret|placeholder|selection)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{1,3}(?:\/(?:\d+|\[[^\]]*\]))?(?![\w-])/g

describe("design rules policy", () => {
  it("rule 1: no arbitrary pixel font sizes outside exempt areas", () => {
    const violations = scan(
      "text-px",
      [".tsx", ".astro"],
      /\btext-\[[0-9.]+px\]/g
    )
    expect(
      violations,
      "Use the docs/design.md type scale (text-3xl/xl/base/sm/xs); only NewBadge sm 10px is exempt."
    ).toEqual([])
  })

  it("rule 2: no size-3.5 icons", () => {
    const violations = scan("size-3.5", [".tsx", ".astro"], /\bsize-3\.5\b/g)
    expect(
      violations,
      "Use size-3, size-4, size-5 or size-6 for lucide icons as documented in docs/design.md Icons."
    ).toEqual([])
  })

  it("rule 3: no placeholder:text-* font-size overrides", () => {
    const violations = scan(
      "placeholder-size",
      [".tsx", ".astro"],
      /\bplaceholder:text-(?:xs|sm|base|lg|xl|[2-9]xl|\[[^\]]*\])/g
    )
    expect(
      violations,
      "The placeholder must match the typed text; remove the placeholder:text-* size in docs/design.md Type."
    ).toEqual([])
  })

  it("rule 4: no font settings, font-variant-* or off-scale font weights", () => {
    const violations = [
      ...scan(
        "font-settings",
        [".ts", ".tsx", ".astro", ".css"],
        /\bfont-(?:feature|variation)-settings\b/g
      ),
      ...scan(
        "font-settings",
        [".tsx", ".astro", ".css"],
        /\bfont-variant-[a-z-]+\b/g
      ),
      ...scan(
        "font-settings",
        [".tsx", ".astro", ".css"],
        /\bfont-(?:thin|extralight|light|extrabold|black)\b/g
      )
    ]
    expect(
      violations,
      "Only tabular-nums and weights 400-700 are allowed; change the font script instead as noted in docs/design.md Type."
    ).toEqual([])
  })

  it("rule 5: no text-foreground/<opacity> shades outside exempt areas", () => {
    const violations = scan(
      "foreground-opacity",
      [".tsx", ".astro"],
      /\btext-foreground\/\d+(?:\.\d+)?\b/g
    )
    expect(
      violations,
      "Use text-foreground or text-muted-foreground only, per docs/design.md Colour."
    ).toEqual([])
  })

  it("rule 6: no hover transforms, border colours or opacity outside exempt areas", () => {
    const violations = scan(
      "hover-motion",
      [".tsx", ".astro"],
      /\bhover:(?:scale-|-?translate-y-|border-[^\s"'`]+|opacity-(?!100(?![\w/-]))[^\s"'`]+)/g
    )
    expect(
      violations,
      "Use the single hover signal in docs/design.md Hover (no lift, scale, opacity or border-colour hovers)."
    ).toEqual([])
  })

  it("rule 7: no window.confirm or window.alert outside WebMCP handlers", () => {
    const violations = scan(
      "window-dialog",
      [".ts", ".tsx", ".astro"],
      /\bwindow\.(?:confirm|alert)\s*\(/g
    ).filter(
      (violation) => !violation.startsWith("src/lib/webmcp/handlers.ts:")
    )
    expect(
      violations,
      "Use ConfirmDialog/ResponsiveModal as documented in docs/design.md Dialogs."
    ).toEqual([])
  })

  it("rule 8: no ExternalLink import from lucide-react", () => {
    const violations: string[] = []
    const exemptFile = /^src\/components\/ui\/text-link\.tsx$/
    const importPattern =
      /^[ \t]*import\s+(?:type\s+)?([\s\S]*?)\bfrom\s*["']([^"']+)["']/gm

    for (const file of sourceFiles([".ts", ".tsx", ".astro"])) {
      if (exemptFile.test(file)) continue
      const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
      for (const match of content.matchAll(importPattern)) {
        const clause = match[1]
        const moduleName = match[2]
        if (moduleName !== "lucide-react") continue
        const identifier = clause.match(/\bExternalLink\b/)
        if (!identifier) continue

        const offset =
          (match.index ?? 0) +
          match[0].indexOf(clause) +
          (identifier.index ?? 0)
        const lineNumber = content.slice(0, offset).split("\n").length
        const line =
          content.split(/\r?\n/)[lineNumber - 1]?.trim() ?? match[0].trim()
        violations.push(`${file}:${lineNumber}: ${line}`)
      }
    }

    expect(
      violations,
      "Use ExternalLinkIcon from src/components/ui/text-link instead, per docs/design.md Use the shared piece."
    ).toEqual([])
  })

  it("rule 9: no raw Tailwind palette colour utilities outside exempt areas", () => {
    const violations = scan("palette-color", [".tsx", ".astro"], PALETTE_COLOR)
    expect(
      violations,
      "Use semantic token surfaces/text colours and the documented exceptions in docs/design.md Colour."
    ).toEqual([])
  })

  it("rule 10: no hand-rolled bg-muted + rounded-2xl card classes outside cardVariants", () => {
    const violations: string[] = []
    const cardFile = /^src\/components\/ui\/card\.tsx$/

    for (const file of sourceFiles([".tsx", ".astro"])) {
      if (cardFile.test(file)) continue
      const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
      content.split(/\r?\n/).forEach((line, index) => {
        if (!/\bbg-muted\b/.test(line) || !/\brounded-2xl\b/.test(line)) return
        if (isExempt("card-classes", file, line.trim())) return
        violations.push(`${file}:${index + 1}: ${line.trim()}`)
      })
    }

    expect(
      violations,
      "Use cardVariants() from src/components/ui/card instead of copying card classes, as documented in docs/design.md Use the shared piece."
    ).toEqual([])
  })

  it("rule 11: single-sentence toast.success/error/info literals do not end with a full stop", () => {
    const violations: string[] = []
    const toastCall =
      /\btoast\.(?:success|error|info)\(\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g

    for (const file of sourceFiles([".ts", ".tsx"])) {
      const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
      for (const match of content.matchAll(toastCall)) {
        const message = match[2]
        if (!message.endsWith(".")) continue
        if (/\.\s/.test(message.slice(0, -1))) continue
        const offset = match.index ?? 0
        const lineNumber = content.slice(0, offset).split("\n").length
        const line =
          content.split(/\r?\n/)[lineNumber - 1]?.trim() ?? match[0].trim()
        violations.push(`${file}:${lineNumber}: ${line}`)
      }
    }

    expect(
      violations,
      "One sentence has no full stop; two sentences do (docs/design.md Copy)."
    ).toEqual([])
  })

  it("rule 12: spaces around inline tags are kept across line breaks", () => {
    const violations: string[] = []
    const inlineNames = "code|a|strong|em|kbd|TextLink|Term"
    const endsWithClosingTag = new RegExp(
      `(?:</(?:${inlineNames})>|<Term\\b[^>]*/>)$`
    )
    const startsWithOpeningTag = new RegExp(`^<(?:${inlineNames})(?=[\\s>/]|$)`)
    const endsWithWord = /[\p{L}\p{N},.;:)]$/u
    const startsWithWord = /^[\p{L}\p{N}]/u

    for (const file of sourceFiles([".astro"])) {
      const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
      const lines = content.split(/\r?\n/)

      let startIndex = 0
      if (lines[0]?.trim() === "---") {
        const closeIndex = lines.findIndex(
          (line, index) => index > 0 && line.trim() === "---"
        )
        if (closeIndex !== -1) startIndex = closeIndex + 1
      }

      for (let index = startIndex; index < lines.length - 1; index++) {
        const line = lines[index]
        const next = lines[index + 1]
        if (/^\s*[{}]/.test(line) || /^\s*[{}]/.test(next)) continue

        const trimmedLine = line.trimEnd()
        const trimmedNext = next.trimStart()
        const closingMissingSpace =
          endsWithClosingTag.test(trimmedLine) &&
          startsWithWord.test(trimmedNext)
        const openingMissingSpace =
          endsWithWord.test(trimmedLine) &&
          startsWithOpeningTag.test(trimmedNext)
        if (!closingMissingSpace && !openingMissingSpace) continue

        const pair = `${trimmedLine}\n${trimmedNext}`
        if (
          INLINE_SPACING_ALLOWANCES.some(
            (allowance) =>
              allowance.file.test(file) && allowance.pair.test(pair)
          )
        ) {
          continue
        }
        violations.push(`${file}:${index + 1}: ${trimmedLine} | ${trimmedNext}`)
      }
    }

    expect(
      violations,
      "Astro drops a newline-containing whitespace edge next to inline tags. Break inside the tag (e.g. `<code\\n  >text</code\\n> more`) or keep the space on the same line as the tag, and do not change any words."
    ).toEqual([])
  })

  it("rule 13: no raw visible h1 outside header.tsx and the landing page", () => {
    const violations: string[] = []
    const allowedFile =
      /^(?:src\/components\/header\.tsx|src\/components\/landing\/)/
    const h1Tag = /<h1\b[^>]*>/g

    for (const file of sourceFiles([".tsx", ".astro"])) {
      if (allowedFile.test(file)) continue
      const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
      for (const match of content.matchAll(h1Tag)) {
        if (/\bsr-only\b/.test(match[0])) continue
        const offset = match.index ?? 0
        const lineNumber = content.slice(0, offset).split("\n").length
        const line =
          content.split(/\r?\n/)[lineNumber - 1]?.trim() ?? match[0].trim()
        violations.push(`${file}:${lineNumber}: ${line}`)
      }
    }

    expect(
      violations,
      "Use Header for the page title, per docs/design.md Use the shared piece; only an sr-only h1 outside it is allowed."
    ).toEqual([])
  })

  it("rule 14: no hand-rolled clipboard writes outside CopyButton", () => {
    const violations = scan(
      "clipboard",
      [".ts", ".tsx", ".astro"],
      /\bclipboard\s*\??\.write(?:Text)?\b/g
    )
    expect(
      violations,
      "Use CopyButton from src/components/ui/copy-button (label, onCopied, onCopyError), which handles a missing clipboard API and only reports success after the write."
    ).toEqual([])
  })

  it("rule 15: every table uses .data-table", () => {
    const violations: string[] = []
    for (const file of sourceFiles([".tsx", ".astro"])) {
      if (isExempt("raw-table", file, "table")) continue
      const content = readFileSync(path.join(REPO_ROOT, file), "utf8")
      for (const match of content.matchAll(/<table\b[^>]*>?/g)) {
        if (/\bdata-table\b/.test(match[0])) continue
        const line = content.slice(0, match.index).split("\n").length
        violations.push(`${file}:${line}: ${match[0].replace(/\s+/g, " ")}`)
      }
    }
    expect(
      violations,
      'Add className="data-table". globals.css styles bare table, th and td outside any layer, so padding, border and weight utilities on them have no effect.'
    ).toEqual([])
  })
})

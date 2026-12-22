// Greets developers who open devtools with links to the docs and the source.
// No app imports here: this stays a small page script on every route.

export const CONSOLE_LINKS = [
  { label: "Docs", path: "/developers" },
  { label: "Quickstart", path: "/developers/quickstart" },
  { label: "API", path: "/developers/api" },
  { label: "MCP", path: "/developers/mcp" },
  {
    label: "GitHub",
    url: "https://github.com/Dallas-Ng/ntu-mods"
  }
] as const

export const TRY_PATH = "/api/modules/SC1003"
export const CONTRIBUTE_PATH = "/developers/github/first-contribution"

const LABEL_WIDTH = Math.max(...CONSOLE_LINKS.map((link) => link.label.length))

const absoluteHref = (link: (typeof CONSOLE_LINKS)[number]) =>
  "path" in link ? `${location.origin}${link.path}` : link.url

// The takeaway box logo (public/logo.png). Keep it free of percent signs, which
// console.log would read as format specifiers.
const LOGO = String.raw`
    __      __
    \ \    / /
   __\ \__/ /__
  /~~~\ \/ /~~~\
 /_____\__/_____\
 \      |       /
  \     | NTU  /
   \    |     /
    \___|____/
`

// Mid-tones, so they read on both light and dark devtools. Body text keeps the
// console's own colour.
const ACCENT = "color: #ca8a04; font-weight: 700; line-height: 1.2;"
const BADGE =
  "background: #facc15; color: #000000; font-weight: 700; padding: 2px 8px; border-radius: 4px;"
const MUTED = "color: #808080;"
const PLAIN = ""

const rows = CONSOLE_LINKS.map(
  (link) => `%c${link.label.padEnd(LABEL_WIDTH)}%c  ${absoluteHref(link)}`
).join("\n")

console.log(
  `%c${LOGO}\n%cNTUMods%c  Build with NTU course data

${rows}

%c${"Try it".padEnd(LABEL_WIDTH)}%c  await (await fetch("${TRY_PATH}")).json()

Found a bug or have an idea? Pull requests welcome:
${location.origin}${CONTRIBUTE_PATH}
`,
  ACCENT,
  BADGE,
  PLAIN,
  ...CONSOLE_LINKS.flatMap(() => [MUTED, PLAIN]),
  MUTED,
  PLAIN
)

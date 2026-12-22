// Greets developers who open devtools with links to the docs and the source.
// No app imports here: this stays a small page script on every route.

export const CONSOLE_LINKS = [
  { label: "Developer docs", path: "/developers" },
  { label: "Quickstart", path: "/developers/quickstart" },
  { label: "API", path: "/developers/api" },
  { label: "MCP server", path: "/developers/mcp" },
  {
    label: "Source code",
    url: "https://github.com/Dallas-Ng/ntu-mods"
  }
] as const

const LABEL_WIDTH = Math.max(...CONSOLE_LINKS.map((link) => link.label.length))

const absoluteHref = (link: (typeof CONSOLE_LINKS)[number]) =>
  "path" in link ? `${location.origin}${link.path}` : link.url

const rows = CONSOLE_LINKS.map(
  (link) => `${link.label.padEnd(LABEL_WIDTH)}  ${absoluteHref(link)}`
).join("\n")

// The takeaway box logo (public/logo.png). Keep it free of percent signs, which
// console.log would read as format specifiers.
const LOGO = String.raw`
      __            __
      \ \          / /
       \ \        / /
        \ \      / /
    _____\ \____/ /_____
   /~~~~~~\ \~~/ /~~~~~~\
  /________\_\/_/________\
  \          |           /
   \         |  ___     /
    \        | |NTU|   /
     \       |  \_/   /
      \______|_______/
`

console.log(
  `${LOGO}
%cNTUMods%c
Build with NTU course data: free API, JSON files and an MCP server.

${rows}`,
  "background: #facc15; color: #000000; font-size: 16px; font-weight: 700; padding: 4px 8px; border-radius: 4px;",
  ""
)

// Greets developers who open devtools with links to the docs and the source.
// This runs on every route, so keep it small: takeaway() loads on first use.
import { ACCENT, BADGE, LOGO, MUTED, PLAIN } from "@/astro/lib/console-theme"

declare global {
  interface Window {
    takeaway?: (code?: string) => string
  }
}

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

export const CONTRIBUTE_PATH = "/developers/github/first-contribution"

const LABEL_WIDTH = Math.max(...CONSOLE_LINKS.map((link) => link.label.length))

const absoluteHref = (link: (typeof CONSOLE_LINKS)[number]) =>
  "path" in link ? `${location.origin}${link.path}` : link.url

const rows = CONSOLE_LINKS.map(
  (link) => `%c${link.label.padEnd(LABEL_WIDTH)}%c  ${absoluteHref(link)}`
).join("\n")

// The console prints the return value, so return the first step of the order
// rather than leave an "undefined" there.
window.takeaway = (code) => {
  import("@/astro/lib/console-takeaway")
    .then(({ serveTakeaway }) => serveTakeaway(code))
    .catch(() => console.log("The kitchen is closed. Reload and try again."))
  return "Packing your order..."
}

console.log(
  `%c${LOGO}\n%cNTUMods%c  Build with NTU course data

${rows}

%c${"Hungry?".padEnd(LABEL_WIDTH)}%c  Type takeaway()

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

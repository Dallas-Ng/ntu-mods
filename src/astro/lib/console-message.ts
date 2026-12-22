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

// What the kitchen says while an order is made: [first step, second step].
export const ORDER_STEPS = [
  ["Packing your order...", "Adding chopsticks..."],
  ["Firing up the wok...", "Tossing in some AUs..."],
  ["Queueing at the canteen...", "Chope-ing a table with tissue paper..."],
  ["Asking auntie for the special...", "Auntie says add egg..."],
  ["Checking what's fresh today...", "Picking the least soggy one..."],
  ["Boiling the noodles...", "Draining the prerequisites..."],
  ["Reading the menu...", "Pretending to understand the menu..."],
  ["Chopping the syllabus...", "Simmering for 13 weeks..."],
  ["Taking your order...", "Asking if you want chilli..."],
  ["Folding the box...", "Folding it again, properly..."]
] as const

// Starts anywhere, then goes in order, so none repeats until all have shown.
let nextSteps = Math.floor(Math.random() * ORDER_STEPS.length)

// The console prints the return value, so return the first step of the order
// rather than leave an "undefined" there.
window.takeaway = (code) => {
  const [first, second] = ORDER_STEPS[nextSteps]
  nextSteps = (nextSteps + 1) % ORDER_STEPS.length
  import("@/astro/lib/console-takeaway")
    .then(({ serveTakeaway }) => serveTakeaway(second, code))
    .catch(() => console.log("The kitchen is closed. Reload and try again."))
  return first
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

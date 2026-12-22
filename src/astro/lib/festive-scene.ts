import { festiveYear, type Festival } from "@/lib/festive"

type Colour = "primary" | "success" | "warning" | "destructive" | "muted"

interface Art {
  text: string
  colour: Colour
  /** Characters drawn in another colour. They twinkle as the art appears. */
  accents?: Record<string, Colour>
  /** Fireworks open outwards instead of twinkling. */
  burst?: boolean
  className?: string
}

const COLOURS: Record<Colour, string> = {
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  destructive: "text-destructive",
  muted: "text-muted-foreground"
}

// Narrower than this and the side art would crowd the content.
const MIN_GUTTER = 168

const TREE_ACCENTS: Art["accents"] = {
  "*": "warning",
  o: "destructive",
  "+": "muted",
  ".": "muted"
}

const SMALL_TREE: Art = {
  text: String.raw`
   *
  /o\
 /_*_\
/__o__\
  |_|`,
  colour: "success",
  accents: TREE_ACCENTS
}

const GIFT: Art = {
  text: String.raw`
 _\/_
|_||_|
|_||_|`,
  colour: "destructive"
}

const SMALL_SNOWMAN: Art = {
  text: String.raw`
  _[]_
  (">)
 ( : )
(  :  )`,
  colour: "muted",
  accents: { ">": "warning" }
}

const BIG_TREE: Art = {
  text: String.raw`
 .       *       .
        /|\
   +   /o  \   .
      /___*_\
  .    / * \
      /    o\    +
     /_*_____\
 +    /  o  \
     / *    *\  .
    /____o____\
        |_|`,
  colour: "success",
  accents: TREE_ACCENTS
}

const BIG_SNOWMAN: Art = {
  text: String.raw`
 +            .
      ___        +
  .  |___|
    _|___|_   .
     (o o)
 +   ( > )
  \_(  :  )_/    .
   (   :   )
 . (   :   )  +
    '-----'`,
  colour: "muted",
  accents: { ">": "warning", "+": "primary", ".": "primary" }
}

const GLASSES: Art = {
  text: String.raw`
\ : / \ : /
 \_/   \_/
  |     |
 _|_   _|_`,
  colour: "muted",
  accents: { ":": "warning" }
}

const smallFirework = (colour: Colour): Art => ({
  text: String.raw`
 . | .
  \|/
-- * --
  /|\
 ' | '`,
  colour,
  burst: true
})

const bigFirework = (colour: Colour, className: string): Art => ({
  text: String.raw`
     .  |  .
  .   \ | /   .
    '. \|/ .'
 - - -- * -- - -
    .' /|\ '.
  '   / | \   '
     '  |  '`,
  colour,
  burst: true,
  className
})

// Seven-segment digits, three rows each, so any year can be drawn.
const DIGITS = [
  [" _ ", "| |", "|_|"],
  ["   ", "  |", "  |"],
  [" _ ", " _|", "|_ "],
  [" _ ", " _|", " _|"],
  ["   ", "|_|", "  |"],
  [" _ ", "|_ ", " _|"],
  [" _ ", "|_ ", "|_|"],
  [" _ ", "  |", "  |"],
  [" _ ", "|_|", "|_|"],
  [" _ ", "|_|", " _|"]
]

const yearArt = (year: number): Art => ({
  text: [0, 1, 2]
    .map((row) =>
      Array.from(String(year), (digit) => DIGITS[Number(digit)][row]).join(" ")
    )
    .join("\n"),
  colour: "primary"
})

const animates = () =>
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches

const drawArt = ({ text, colour, accents = {}, className }: Art) => {
  const pre = document.createElement("pre")
  pre.className = `font-mono text-xs leading-none ${COLOURS[colour]} ${className ?? ""}`
  // The templates start on their own line to keep the drawing aligned.
  for (const char of text.replace(/^\n/, "")) {
    const accent = accents[char]
    if (!accent) {
      pre.append(char)
      continue
    }
    const span = document.createElement("span")
    span.className = COLOURS[accent]
    span.textContent = char
    pre.append(span)
  }
  return pre
}

// Everything plays once and settles within five seconds, so nothing keeps
// moving beside the text someone is reading.
const play = (pre: HTMLElement, art: Art, index: number) => {
  if (art.burst) {
    pre.animate(
      [
        { opacity: 0, transform: "scale(0.2)" },
        { opacity: 1, transform: "scale(1)", offset: 0.5 },
        { opacity: 0.2, transform: "scale(1.05)", offset: 0.8 },
        { opacity: 1, transform: "scale(1)" }
      ],
      {
        duration: 1800,
        delay: index * 450,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
        fill: "backwards"
      }
    )
    return
  }
  pre.querySelectorAll("span").forEach((span, i) => {
    span.animate([{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], {
      duration: 1400,
      delay: (i % 5) * 250,
      iterations: 2,
      easing: "ease-in-out"
    })
  })
}

const layer = (className: string) => {
  const element = document.createElement("div")
  element.setAttribute("aria-hidden", "true")
  element.setAttribute("data-nosnippet", "")
  element.dataset.festive = ""
  element.className = `pointer-events-none select-none print:hidden ${className}`
  return element
}

const addArt = (parent: HTMLElement, arts: Art[]) => {
  const drawn = arts.map((art) => ({ art, pre: drawArt(art) }))
  parent.append(...drawn.map(({ pre }) => pre))
  if (!animates()) return
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    observer.disconnect()
    drawn.forEach(({ art, pre }, index) => play(pre, art, index))
  })
  observer.observe(parent)
}

/**
 * A row of small art standing on the footer's top edge, in its margin. Phones
 * only have room for the outermost drawing on each side. The row has no height
 * and overflows upwards; it is not positioned, so page scrims (the map tour)
 * still cover it and the footer.
 */
const decorateFooter = (left: Art[], right: Art[], greeting: string) => {
  const footer = document.querySelector<HTMLElement>("[data-site-footer]")
  if (!footer) return

  const scene = layer("container flex h-0 items-end justify-between gap-3")
  const group = "mb-1 flex shrink-0 items-end gap-4"
  const start = document.createElement("div")
  start.className = `${group} max-sm:[&>:not(:first-child)]:hidden`
  const end = document.createElement("div")
  end.className = `${group} max-sm:[&>:not(:last-child)]:hidden`
  const text = document.createElement("p")
  text.className = "text-muted-foreground mb-1 text-center text-xs"
  text.textContent = greeting

  scene.append(start, text, end)
  footer.prepend(scene)
  addArt(start, left)
  addArt(end, right)
}

/** Larger art in the empty space beside the content, if there is enough. */
const decorateSides = (left: Art[], right: Art[]) => {
  const main = document.querySelector("main")
  const content = main?.firstElementChild
  if (!main || !content) return

  const column = "absolute inset-y-0 overflow-hidden pt-24"
  const stack = "flex flex-col items-center gap-10"
  const sides = [
    { element: layer(`${column} left-0 ${stack}`), arts: left },
    { element: layer(`${column} right-0 ${stack}`), arts: right }
  ]

  const fit = () => {
    const gutter =
      content.getBoundingClientRect().left - main.getBoundingClientRect().left
    for (const { element } of sides) {
      element.hidden = gutter < MIN_GUTTER
      element.style.width = `${gutter}px`
    }
  }
  fit()
  // Before the content, so anything the page layers on top covers it.
  main.prepend(...sides.map(({ element }) => element))
  for (const { element, arts } of sides) addArt(element, arts)
  new ResizeObserver(fit).observe(main)
}

const LOGO_ART: Record<Festival, string> = {
  // A Santa hat over the box's left corner.
  christmas: `<svg viewBox="0 0 24 20" class="absolute -top-1.5 -left-2 w-5 -rotate-12"><path d="M4 15C5 7 10 2 15 3c4 1 6 4 6 7l-3-2 1 7Z" fill="hsl(var(--destructive))"/><rect x="2" y="13" width="19" height="5" rx="2.5" fill="white" stroke="black"/><circle cx="21" cy="11" r="2.5" fill="white" stroke="black"/></svg>`,
  // Sparks at the tips of the two chopsticks.
  "new-year": `<svg viewBox="0 0 30 30" class="text-warning absolute -top-1 left-0 size-7.5 overflow-visible" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M12-2v2M8-.5l1.300 1.300M7 3.500h2M16-.5l-1.300 1.300M23-4v2M19-2.500l1.300 1.300M27-2.500l-1.300 1.300M26 1.500h2"/></svg>`
}

const decorateLogo = (festival: Festival) => {
  const logo = document.querySelector("[data-site-logo]")
  if (!logo) return
  logo.classList.add("relative")
  const art = layer("absolute top-1/2 left-0 size-7.5 -translate-y-1/2")
  art.innerHTML = LOGO_ART[festival]
  logo.append(art)
}

export function decorate(festival: Festival) {
  decorateLogo(festival)

  if (festival === "christmas") {
    decorateFooter(
      [SMALL_TREE, GIFT],
      [SMALL_SNOWMAN, SMALL_TREE],
      "Merry Christmas"
    )
    decorateSides([BIG_TREE], [BIG_SNOWMAN])
    return
  }

  const { year, arrived } = festiveYear()
  decorateFooter(
    [smallFirework("warning"), GLASSES],
    [yearArt(year)],
    arrived ? "Happy New Year" : "See you next year"
  )
  decorateSides(
    [
      bigFirework("warning", "-translate-x-3"),
      bigFirework("primary", "translate-x-3")
    ],
    [bigFirework("destructive", ""), yearArt(year)]
  )
}

import { festiveYear, type Festival } from "@/lib/festive"
import { getIndexTypeStyle } from "@/lib/get-index-type-style"

type ClassType = "LEC" | "LAB" | "SEM" | "TUT" | "DES" | "PRJ"

// Narrower than this and the side art would crowd the content.
const MIN_GUTTER = 184

/** The class type's solid colour. Follows the palette picked in Appearance. */
const solid = (type: ClassType) =>
  `hsl(var(--index-${type.toLowerCase()}-border))`

const fromHtml = (html: string) => {
  const template = document.createElement("template")
  template.innerHTML = html
  return template.content.firstElementChild as HTMLElement
}

/** Marks a piece that pops in when its drawing is first seen. */
const PIECE = `data-piece="" style="transform-box:fill-box;transform-origin:center"`

const star = (size: number) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${solid("SEM")}" stroke="${solid("SEM")}" stroke-width="2" stroke-linejoin="round" ${PIECE}><path d="m12 3 2.700 5.600 6.200.8-4.500 4.300 1.100 6.100L12 16.900l-5.500 2.900 1.100-6.100L3.100 9.400l6.200-.8Z"/></svg>`

// The tree is a timetable of its own: greens for the branches, a few other
// class types as the decorations.
const TREE: ClassType[][] = [
  ["LAB"],
  ["LEC", "LAB"],
  ["LAB", "PRJ", "LEC"],
  ["LEC", "LAB", "SEM", "LAB"]
]

/** A tree of timetable blocks. */
const tree = () => {
  const rows = TREE.map((row) => {
    const cells = row
      .map(
        (type) =>
          `<i ${PIECE.replace('style="', `style="background:${solid(type)};`)} class="h-2 w-3 rounded-xs 2xl:group-data-roomy:h-4 2xl:group-data-roomy:w-6"></i>`
      )
      .join("")
    return `<div class="flex gap-0.5 2xl:group-data-roomy:gap-1">${cells}</div>`
  })
  return fromHtml(
    `<div class="flex flex-col items-center gap-0.5 2xl:group-data-roomy:gap-1">${star(12)}${rows.join("")}</div>`
  )
}

// The chopsticks above the hat, in the logo's 400 by 400 frame.
const CHOPSTICKS = "M145 0H196L211 88 171 94ZM268 0H345V45L303 84 236 88Z"

/**
 * A Santa hat pulled over the box, drawn like the logo: flat fills with a heavy
 * black outline. The top of the logo is drawn again over it, so the chopsticks
 * poke through. `id` keeps the clip path unique on the page.
 */
const santaHat = (logo: string, id: string) =>
  `<clipPath id="${id}"><path d="${CHOPSTICKS}"/></clipPath><g stroke="black" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"><path d="M92 146C104 84 164 46 236 50c74 4 122 44 138 104l-62-36Z" fill="hsl(var(--destructive))"/><rect x="66" y="124" width="262" height="48" rx="24" transform="rotate(-8 197 148)" fill="white"/><circle cx="374" cy="166" r="22" fill="white"/></g><image href="${logo}" width="400" height="400" clip-path="url(#${id})"/><path d="M179 93L205 89M250 87L288 85" stroke="black" stroke-width="11" stroke-linecap="round"/>`

/** Short strokes around a point, like a lit sparkler. */
const sparks = (x: number, y: number, type: ClassType) =>
  Array.from({ length: 7 }, (_, i) => {
    const angle = ((i * 30 + 180) * Math.PI) / 180
    const at = (radius: number) =>
      `${(x + radius * Math.cos(angle)).toFixed(1)} ${(y + radius * Math.sin(angle)).toFixed(1)}`
    return `<path d="M${at(30)}L${at(i % 2 ? 50 : 62)}" stroke="${solid(type)}"/>`
  }).join("")

/** The logo's noodle box, dressed for the festival. */
const noodleBox = (festival: Festival) => {
  const extra =
    festival === "christmas"
      ? santaHat("/logo-lg.webp", "festive-box-hat")
      : `<g ${PIECE} stroke-width="11" stroke-linecap="round">${sparks(172, 32, "SEM")}${sparks(302, 14, "PRJ")}</g>`
  return fromHtml(
    `<svg viewBox="50 -45 356 445" class="h-13 2xl:group-data-roomy:h-28" fill="none"><image href="/logo-lg.webp" width="400" height="400"/>${extra}</svg>`
  )
}

/** A firework: three rings of round-ended strokes, one class colour each. */
const firework = (types: [ClassType, ClassType, ClassType], size: number) => {
  const rings = [
    { from: 9, to: 17, turn: 0 },
    { from: 24, to: 35, turn: 15 },
    { from: 42, to: 46, turn: 0 }
  ].map(({ from, to, turn }, ring) => {
    const strokes = Array.from(
      { length: 12 },
      (_, i) =>
        `<path d="M50 ${50 - from}V${50 - to}" transform="rotate(${i * 30 + turn} 50 50)"/>`
    ).join("")
    return `<g ${PIECE} stroke="${solid(types[ring])}">${strokes}</g>`
  })
  return fromHtml(
    `<svg viewBox="0 0 100 100" width="${size}" height="${size}" fill="none" stroke-width="3.5" stroke-linecap="round">${rings.join("")}</svg>`
  )
}

// Digits on a 3 by 5 grid, one row per group of three.
const DIGITS = [
  "111101101101111",
  "010110010010111",
  "111001111100111",
  "111001111001111",
  "101101111001001",
  "111100111001111",
  "111100111101111",
  "111001001001001",
  "111101111101111",
  "111101111001111"
]
const DIGIT_COLOURS: ClassType[] = ["TUT", "LEC", "SEM", "PRJ"]

/** The year, each digit filled in like slots on the timetable grid. */
const yearBlocks = (year: number) => {
  const digits = Array.from(String(year), (digit, position) => {
    const cells = Array.from(DIGITS[Number(digit)], (on, i) =>
      on === "1"
        ? `<rect x="${(position * 4 + (i % 3)) * 10}" y="${Math.floor(i / 3) * 10}" width="9" height="9" rx="2"/>`
        : ""
    ).join("")
    return `<g ${PIECE} fill="${solid(DIGIT_COLOURS[position % 4])}">${cells}</g>`
  })
  return fromHtml(
    `<svg viewBox="0 0 149 49" class="h-7 2xl:group-data-roomy:h-11">${digits.join("")}</svg>`
  )
}

const layer = (className: string) => {
  const element = document.createElement("div")
  element.setAttribute("aria-hidden", "true")
  element.setAttribute("data-nosnippet", "")
  element.dataset.festive = ""
  element.className = `pointer-events-none select-none print:hidden ${className}`
  return element
}

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

// Pieces pop in once, the first time they are seen, then stay still, so
// nothing keeps moving beside the text someone is reading.
const playOnce = (parent: HTMLElement) => {
  if (reducedMotion()) return
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    observer.disconnect()
    parent.querySelectorAll("[data-piece]").forEach((piece, i) => {
      piece.animate(
        [
          { opacity: 0, transform: "scale(0.6)" },
          { opacity: 1, transform: "scale(1)" }
        ],
        {
          duration: 500,
          delay: i * 90,
          easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          fill: "backwards"
        }
      )
    })
  })
  observer.observe(parent)
}

/**
 * A row of small art standing on the footer's top edge, in its margin. The row
 * has no height and overflows upwards; it is not positioned, so page scrims
 * (the map tour) still cover it and the footer.
 */
const decorateFooter = (left: Element, right: Element, greeting: string) => {
  const footer = document.querySelector("[data-site-footer]")
  if (!footer) return

  const scene = layer(
    "group container flex h-0 items-end justify-between gap-3 [&>*]:mb-1 [&>*]:shrink-0"
  )
  // The feedback panel is narrower than the footer, so on wide screens the art
  // has room to stand taller beside it.
  scene.toggleAttribute(
    "data-roomy",
    document.getElementById("feedback-heading") !== null
  )
  const text = document.createElement("p")
  text.className = "text-muted-foreground text-xs"
  text.textContent = greeting

  scene.append(left, text, right)
  footer.prepend(scene)
  playOnce(scene)
}

/** One thing in a gutter: where it is, and how far away it seems. */
interface Drift {
  element: Element
  side: "left" | "right"
  top: number
  /** Position across the gutter, 0 to 1. */
  across: number
  tilt?: number
  /** Pixels moved per pixel scrolled: larger is closer. */
  speed: number
}

/** Loose pieces in the empty space beside the content, if there is enough. */
const decorateSides = (drifts: Drift[]) => {
  const main = document.querySelector("main")
  const content = main?.firstElementChild
  if (!main || !content) return

  const sides = {
    left: layer("absolute inset-y-0 left-0 overflow-hidden"),
    right: layer("absolute inset-y-0 right-0 overflow-hidden")
  }
  const pieces = drifts.map(({ element, side, top, across, tilt, speed }) => {
    const piece = document.createElement("div")
    piece.className = "absolute"
    piece.style.top = `${top}px`
    piece.style.left = `${across * 100}%`
    piece.style.translate = "-50% 0"
    piece.style.rotate = `${tilt ?? 0}deg`
    piece.append(element)
    sides[side].append(piece)
    return { piece, speed }
  })

  const fit = () => {
    const gutter =
      content.getBoundingClientRect().left - main.getBoundingClientRect().left
    for (const side of Object.values(sides)) {
      side.hidden = gutter < MIN_GUTTER
      side.style.width = `${gutter}px`
    }
  }
  fit()
  // Before the content, so anything the page layers on top covers it.
  main.prepend(sides.left, sides.right)
  Object.values(sides).forEach(playOnce)
  new ResizeObserver(fit).observe(main)

  // Pieces only move while the page is scrolled, never by themselves.
  if (reducedMotion()) return
  let frame = 0
  const drift = () => {
    frame = 0
    if (sides.left.hidden) return
    for (const { piece, speed } of pieces) {
      piece.style.translate = `-50% ${window.scrollY * speed}px`
    }
  }
  window.addEventListener(
    "scroll",
    () => {
      frame ||= requestAnimationFrame(drift)
    },
    { passive: true }
  )
}

/** A class block that has come loose from the timetable. */
const looseBlock = (type: ClassType) => {
  const { background, text } = getIndexTypeStyle(type)
  return fromHtml(
    `<span ${PIECE} class="flex h-6 w-10 items-center justify-center rounded text-xs font-semibold ${background} ${text}">${type}</span>`
  )
}

const snowflake = (size: number) => {
  const arms = [0, 60, 120, 180, 240, 300]
    .map(
      (turn) =>
        `<path d="M12 12V2M9.500 4 12 6.500 14.500 4" transform="rotate(${turn} 12 12)"/>`
    )
    .join("")
  return fromHtml(
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="text-muted-foreground" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${PIECE}>${arms}</svg>`
  )
}

// Uneven on purpose: matching heights on both sides look like a frame.
const snowfall = (): Drift[] => [
  { element: snowflake(20), side: "left", top: 70, across: 0.3, speed: 0.12 },
  {
    element: looseBlock("LAB"),
    side: "left",
    top: 190,
    across: 0.62,
    tilt: -14,
    speed: 0.22
  },
  { element: snowflake(14), side: "left", top: 330, across: 0.2, speed: 0.08 },
  { element: snowflake(28), side: "left", top: 520, across: 0.5, speed: 0.18 },
  {
    element: looseBlock("PRJ"),
    side: "left",
    top: 700,
    across: 0.3,
    tilt: 18,
    speed: 0.25
  },
  { element: snowflake(16), side: "left", top: 900, across: 0.7, speed: 0.1 },
  { element: snowflake(14), side: "right", top: 40, across: 0.7, speed: 0.08 },
  {
    element: snowflake(26),
    side: "right",
    top: 150,
    across: 0.35,
    speed: 0.18
  },
  {
    element: looseBlock("LEC"),
    side: "right",
    top: 360,
    across: 0.65,
    tilt: 12,
    speed: 0.24
  },
  { element: snowflake(16), side: "right", top: 480, across: 0.25, speed: 0.1 },
  {
    element: looseBlock("SEM"),
    side: "right",
    top: 640,
    across: 0.45,
    tilt: -20,
    speed: 0.2
  },
  { element: snowflake(22), side: "right", top: 820, across: 0.7, speed: 0.14 }
]

const fireworks = (): Drift[] => [
  {
    element: firework(["SEM", "PRJ", "SEM"], 120),
    side: "left",
    top: 50,
    across: 0.4,
    speed: 0.1
  },
  {
    element: firework(["TUT", "LEC", "TUT"], 64),
    side: "left",
    top: 230,
    across: 0.72,
    speed: 0.2
  },
  {
    element: firework(["DES", "TUT", "DES"], 88),
    side: "left",
    top: 560,
    across: 0.35,
    speed: 0.14
  },
  {
    element: firework(["LEC", "LAB", "LEC"], 72),
    side: "right",
    top: 110,
    across: 0.7,
    speed: 0.18
  },
  {
    element: firework(["PRJ", "DES", "PRJ"], 136),
    side: "right",
    top: 300,
    across: 0.45,
    speed: 0.1
  },
  {
    element: firework(["SEM", "LAB", "SEM"], 60),
    side: "right",
    top: 640,
    across: 0.65,
    speed: 0.22
  }
]

const LOGO_ART: Record<Festival, string> = {
  christmas: `<svg viewBox="0 0 400 400" class="size-full overflow-visible" fill="none">${santaHat("/logo.webp", "festive-logo-hat")}</svg>`,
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
    decorateFooter(tree(), noodleBox(festival), "Merry Christmas")
    decorateSides(snowfall())
    return
  }

  const { year, arrived } = festiveYear()
  decorateFooter(
    noodleBox(festival),
    yearBlocks(year),
    arrived ? "Happy New Year" : "See you next year"
  )
  decorateSides(fireworks())
}

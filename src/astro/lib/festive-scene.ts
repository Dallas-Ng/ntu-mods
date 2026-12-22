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

/** A tree of real timetable blocks. */
const bigTree = () => {
  const rows = TREE.map((row) => {
    const cells = row
      .map((type) => {
        const { background, text } = getIndexTypeStyle(type)
        return `<span ${PIECE} class="flex h-6 w-9 items-center justify-center rounded text-xs font-semibold ${background} ${text}">${type}</span>`
      })
      .join("")
    return `<div class="flex gap-1">${cells}</div>`
  })
  return fromHtml(
    `<div class="flex flex-col items-center gap-1">${star(22)}${rows.join("")}<span class="bg-accent h-4 w-9 rounded"></span></div>`
  )
}

/** The same tree in miniature, for the footer. */
const smallTree = () => {
  const rows = TREE.map((row) => {
    const cells = row
      .map(
        (type) =>
          `<i ${PIECE.replace('style="', `style="background:${solid(type)};`)} class="h-2 w-3 rounded-xs"></i>`
      )
      .join("")
    return `<div class="flex gap-0.5">${cells}</div>`
  })
  return fromHtml(
    `<div class="flex flex-col items-center gap-0.5">${star(12)}${rows.join("")}</div>`
  )
}

// Drawn like the logo: flat fills with a heavy black outline.
const SANTA_HAT = `<g stroke="black" stroke-width="13" stroke-linejoin="round"><path d="M160 22C168-52 218-104 282-92c50 9 78 48 82 92l-44-34 2 56Z" fill="hsl(var(--destructive))"/><rect x="140" y="2" width="200" height="42" rx="21" fill="white"/><circle cx="364" cy="8" r="23" fill="white"/></g>`

/** Short strokes around a point, like a lit sparkler. */
const sparks = (x: number, y: number, type: ClassType) =>
  Array.from({ length: 7 }, (_, i) => {
    const angle = ((i * 30 + 180) * Math.PI) / 180
    const at = (radius: number) =>
      `${(x + radius * Math.cos(angle)).toFixed(1)} ${(y + radius * Math.sin(angle)).toFixed(1)}`
    return `<path d="M${at(30)}L${at(i % 2 ? 50 : 62)}" stroke="${solid(type)}"/>`
  }).join("")

/** The logo's noodle box, dressed for the festival. */
const noodleBox = (festival: Festival, width: number) => {
  const extra =
    festival === "christmas"
      ? SANTA_HAT
      : `<g ${PIECE} stroke-width="11" stroke-linecap="round">${sparks(172, 32, "SEM")}${sparks(302, 14, "PRJ")}</g>`
  return fromHtml(
    `<svg viewBox="50 -115 340 515" width="${width}" height="${Math.round((width * 515) / 340)}" fill="none"><image href="/logo-lg.webp" width="400" height="400"/>${extra}</svg>`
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
const yearBlocks = (year: number, width: number) => {
  const digits = Array.from(String(year), (digit, position) => {
    const cells = Array.from(DIGITS[Number(digit)], (on, i) =>
      on === "1"
        ? `<rect x="${(position * 4 + (i % 3)) * 10}" y="${Math.floor(i / 3) * 10}" width="9" height="9" rx="2"/>`
        : ""
    ).join("")
    return `<g ${PIECE} fill="${solid(DIGIT_COLOURS[position % 4])}">${cells}</g>`
  })
  return fromHtml(
    `<svg viewBox="0 0 149 49" width="${width}" height="${Math.round((width * 49) / 149)}">${digits.join("")}</svg>`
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

// Pieces pop in once, the first time they are seen, then stay still, so
// nothing keeps moving beside the text someone is reading.
const playOnce = (parent: HTMLElement) => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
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
    "container flex h-0 items-end justify-between gap-3 [&>*]:mb-1 [&>*]:shrink-0"
  )
  const text = document.createElement("p")
  text.className = "text-muted-foreground text-xs"
  text.textContent = greeting

  scene.append(left, text, right)
  footer.prepend(scene)
  playOnce(scene)
}

/** Larger art in the empty space beside the content, if there is enough. */
const decorateSides = (left: Element[], right: Element[]) => {
  const main = document.querySelector("main")
  const content = main?.firstElementChild
  if (!main || !content) return

  const column =
    "absolute inset-y-0 flex flex-col items-center gap-6 overflow-hidden pt-24"
  const sides = [layer(`${column} left-0`), layer(`${column} right-0`)]
  sides[0].append(...left)
  sides[1].append(...right)

  const fit = () => {
    const gutter =
      content.getBoundingClientRect().left - main.getBoundingClientRect().left
    for (const side of sides) {
      side.hidden = gutter < MIN_GUTTER
      side.style.width = `${gutter}px`
    }
  }
  fit()
  // Before the content, so anything the page layers on top covers it.
  main.prepend(...sides)
  sides.forEach(playOnce)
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
    decorateFooter(smallTree(), noodleBox(festival, 38), "Merry Christmas")
    decorateSides([bigTree()], [noodleBox(festival, 100)])
    return
  }

  const { year, arrived } = festiveYear()
  decorateFooter(
    noodleBox(festival, 38),
    yearBlocks(year, 84),
    arrived ? "Happy New Year" : "See you next year"
  )
  decorateSides(
    [firework(["SEM", "PRJ", "SEM"], 128), firework(["TUT", "LEC", "TUT"], 88)],
    [noodleBox(festival, 100), yearBlocks(year, 128)]
  )
}

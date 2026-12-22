import { festiveYear, type Festival } from "@/lib/festive"
import { getIndexTypeStyle } from "@/lib/get-index-type-style"

type ClassType = "LEC" | "LAB" | "SEM" | "TUT" | "DES" | "PRJ"

type Side = "left" | "right"
const SIDES: Side[] = ["left", "right"]

// Narrower than this and a class block no longer fits beside the content.
const MIN_GUTTER = 64
// From this width drawings are full size; below it they shrink to fit.
const ROOMY_GUTTER = 184
// The heights in the lists below are out of this, then stretched to the window.
const PATTERN_HEIGHT = 1000
// Room above the window for the tallest drawing to leave before it wraps.
const OFFSCREEN = 160
// How fast each side scrolls against the page. Every piece on a side shares one
// rate: with their own, they would drift into each other on a long page.
const SCROLL_RATE = { left: 0.88, right: 0.8 }

/** The class type's solid colour. Follows the palette picked in Appearance. */
const solid = (type: ClassType) =>
  `hsl(var(--index-${type.toLowerCase()}-border))`

const fromHtml = (html: string) => {
  const template = document.createElement("template")
  template.innerHTML = html
  return template.content.firstElementChild as HTMLElement
}

/** Marks a piece that pops in when the art first appears. */
const PIECE = `data-piece="" style="transform-box:fill-box;transform-origin:center"`

// The chopsticks above the hat, in the logo's 400 by 400 frame.
const CHOPSTICKS = "M145 0H196L211 88 171 94ZM268 0H345V45L303 84 236 88Z"

/**
 * A Santa hat pulled over the box, drawn like the logo: flat fills with a heavy
 * black outline. The top of the logo is drawn again over it, so the chopsticks
 * poke through.
 */
const santaHat = (logo: string) =>
  `<clipPath id="festive-hat"><path d="${CHOPSTICKS}"/></clipPath><g stroke="black" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"><path d="M92 146C104 84 164 46 236 50c74 4 122 44 138 104l-62-36Z" fill="hsl(var(--destructive))"/><rect x="66" y="124" width="262" height="48" rx="24" transform="rotate(-8 197 148)" fill="white"/><circle cx="374" cy="166" r="22" fill="white"/></g><image href="${logo}" width="400" height="400" clip-path="url(#festive-hat)"/><path d="M179 93L205 89M250 87L288 85" stroke="black" stroke-width="11" stroke-linecap="round"/>`

const round = (value: number) => Number(value.toFixed(3))

/**
 * A firework: three rings of round-ended strokes, one class colour each. Half
 * strength, like the year, so it stays quieter than the page's own content.
 */
const firework = (types: [ClassType, ClassType, ClassType], size: number) => {
  const rings = [
    { from: 9, to: 17, turn: 0 },
    { from: 24, to: 35, turn: 15 },
    { from: 42, to: 46, turn: 0 }
  ].map(({ from, to, turn }, ring) => {
    const strokes = Array.from({ length: 12 }, (_, i) => {
      const angle = ((i * 30 + turn) * Math.PI) / 180
      const sin = Math.sin(angle)
      const cos = Math.cos(angle)
      const at = (radius: number) =>
        `${round(50 + radius * sin)} ${round(50 - radius * cos)}`
      return `M${at(from)}L${at(to)}`
    }).join("")
    return `<g ${PIECE} stroke="${solid(types[ring])}"><path d="${strokes}"/></g>`
  })
  return fromHtml(
    `<svg viewBox="0 0 100 100" class="opacity-50" width="${size}" height="${size}" fill="none" stroke-width="3.5" stroke-linecap="round">${rings.join("")}</svg>`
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

// A 9 by 9 cell with 2px rounded corners, as rect rx="2".
const cell = (x: number, y: number) =>
  `M${x + 2} ${y}h5a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z`

/** The year, each digit filled in like slots on the timetable grid. */
const yearBlocks = (year: number) => {
  const digits = Array.from(String(year), (digit, position) => {
    const cells = Array.from(DIGITS[Number(digit)], (on, i) =>
      on === "1"
        ? cell((position * 4 + (i % 3)) * 10, Math.floor(i / 3) * 10)
        : ""
    ).join("")
    return `<g ${PIECE} fill="${solid(DIGIT_COLOURS[position % 4])}"><path d="${cells}"/></g>`
  })
  return fromHtml(
    `<svg viewBox="0 0 149 49" width="112" height="37" class="opacity-50">${digits.join("")}</svg>`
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

const PLAYED_KEY = "festive-played"

/**
 * Pieces pop in once per visit, not again on every page. Called in the same
 * task that adds them: any later and they would paint first, vanish, then pop.
 */
const popIn = (parents: Element[]) => {
  if (reducedMotion()) return
  try {
    if (sessionStorage.getItem(PLAYED_KEY)) return
    sessionStorage.setItem(PLAYED_KEY, "1")
  } catch {
    // Without storage it cannot tell a first page from a later one, so skip.
    return
  }
  for (const parent of parents) {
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
  }
}

const stickyBox = (side: HTMLElement) => {
  const box = document.createElement("div")
  box.className = "sticky top-0 h-screen"
  const strip = document.createElement("div")
  strip.className = "absolute inset-x-0 top-0"
  strip.style.willChange = "transform"
  box.append(strip)
  side.append(box)
  return strip
}

/**
 * Drops pop-in hooks from a cloned pattern copy; only the primary copy
 * animates.
 */
const withoutPiece = (element: Element) => {
  const clone = element.cloneNode(true)
  if (!(clone instanceof Element)) return element
  clone.removeAttribute("data-piece")
  clone.querySelectorAll("[data-piece]").forEach((piece) => {
    piece.removeAttribute("data-piece")
  })
  return clone
}

/** One thing in a gutter: where it is, and how far away it seems. */
interface Drift {
  element: Element
  side: Side
  /** Position down the window, out of PATTERN_HEIGHT. */
  top: number
  /** Position across the gutter, 0 to 1. */
  across: number
  tilt?: number
}

interface Wrapper {
  node: HTMLDivElement
  top: number
  copy: number
  scalable: boolean
}

interface SideArt {
  layer: HTMLElement
  strip: HTMLElement
}

/**
 * Loose pieces in the empty space beside the content, from the top of the page
 * to the footer. Each side is a window-high box that sticks while the page
 * scrolls, holding one moving strip with two copies of the pattern a range
 * apart, so a long page needs no more elements than a short one.
 */
const decorateSides = (makeDrifts: () => Drift[]) => {
  const main = document.querySelector("main")
  const page = main?.parentElement
  // Full-width pages mark the element their text lines up with.
  const content =
    main?.querySelector("[data-content-edge]") ?? main?.firstElementChild
  if (!main || !page || !content) return
  const feedback = document
    .getElementById("feedback-heading")
    ?.closest("section")?.firstElementChild
  const footer = page.querySelector(":scope > footer")

  const still = reducedMotion()
  type ScrollTimelineCtor = new (options: {
    source: Element
    axis: "block"
  }) => AnimationTimeline
  const ScrollTimeline = (
    window as Window & { ScrollTimeline?: ScrollTimelineCtor }
  ).ScrollTimeline

  const wrappers: Wrapper[] = []
  let art: Record<Side, SideArt> | null = null
  let currentRange = 0
  let lastGutter: number | null = null
  let lastHeight: number | null = null
  let lastWindowHeight: number | null = null
  let lastMaxScroll: number | null = null
  let visible = false

  const buildArt = () => {
    const built = {} as Record<Side, SideArt>
    // `clip`, not `hidden`: a hidden overflow would stop the box from sticking.
    for (const side of SIDES) {
      const sideLayer = layer(
        side === "left"
          ? "absolute top-0 left-0 overflow-clip"
          : "absolute top-0 right-0 overflow-clip"
      )
      built[side] = { layer: sideLayer, strip: stickyBox(sideLayer) }
    }
    for (const { element, side, top, across, tilt } of makeDrifts()) {
      for (const copy of [0, 1]) {
        const piece = document.createElement("div")
        piece.className = "absolute"
        piece.style.left = `${across * 100}%`
        piece.style.rotate = `${tilt ?? 0}deg`
        piece.style.translate = "-50%"
        piece.append(copy === 0 ? element : withoutPiece(element))
        built[side].strip.append(piece)
        wrappers.push({
          node: piece,
          top,
          copy,
          scalable: element instanceof SVGElement
        })
      }
    }
    return built
  }

  const applyRange = (range: number, windowHeight: number) => {
    if (!art) return
    for (const { node, top, copy } of wrappers) {
      const base = (top / PATTERN_HEIGHT) * range
      // A piece already past the bottom of the window belongs above it, as in
      // the old per-piece wrap, so the copy that is visible at scroll 0 matches.
      const start = base > windowHeight ? base - range : base
      node.style.top = `${start + copy * range}px`
    }
    for (const side of SIDES) {
      art[side].strip.style.height = `${range * 2}px`
    }
  }

  const applyScale = (scale: number) => {
    for (const { node, scalable } of wrappers) {
      // Class blocks keep their size, so their text stays readable.
      if (scalable) node.style.scale = `${scale}`
    }
  }

  const animations: Record<Side, Animation | null> = { left: null, right: null }
  let timeline: AnimationTimeline | null = null
  let listening = false
  let frame = 0

  const place = (scrolled: number) => {
    if (!art || still) return
    for (const side of SIDES) {
      const shift = (scrolled * SCROLL_RATE[side]) % currentRange
      art[side].strip.style.transform = `translateY(${-shift}px)`
    }
  }

  const onScroll = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      if (listening) place(window.scrollY)
    })
  }

  const startFallback = () => {
    if (listening) return
    listening = true
    window.addEventListener("scroll", onScroll, { passive: true })
  }

  const stopFallback = () => {
    if (!listening) return
    listening = false
    window.removeEventListener("scroll", onScroll)
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }

  const stopAnimations = () => {
    for (const side of SIDES) {
      animations[side]?.cancel()
      animations[side] = null
    }
  }

  const syncAnimations = (maxScroll: number) => {
    const current = art
    if (!current || !ScrollTimeline) return
    if (maxScroll <= 0) {
      stopAnimations()
      return
    }
    timeline ||= new ScrollTimeline({
      source: document.documentElement,
      axis: "block"
    })
    for (const side of SIDES) {
      const iterations = (maxScroll * SCROLL_RATE[side]) / currentRange
      const keyframes: Keyframe[] = [
        { transform: "translateY(0)" },
        { transform: `translateY(-${currentRange}px)` }
      ]
      const make = () =>
        current[side].strip.animate(keyframes, {
          easing: "linear",
          fill: "both",
          iterations,
          timeline
        })
      const animation = animations[side]
      if (!animation) {
        animations[side] = make()
      } else if (animation.effect instanceof KeyframeEffect) {
        animation.effect.setKeyframes(keyframes)
        animation.effect.updateTiming({ iterations })
      } else {
        animation.cancel()
        animations[side] = make()
      }
    }
  }

  const fit = () => {
    const box = main.getBoundingClientRect()
    const contentBox = content.getBoundingClientRect()
    const edge =
      contentBox.left + parseFloat(getComputedStyle(content).paddingLeft)
    const feedbackLeft = feedback?.getBoundingClientRect().left ?? edge
    // The feedback panel below can be wider than the content.
    const gutter = Math.min(edge, feedbackLeft) - box.left
    const bottom = footer?.getBoundingClientRect().top ?? box.bottom
    const height = bottom - box.top
    const windowHeight = window.innerHeight
    const range = windowHeight + OFFSCREEN
    const maxScroll = Math.max(
      0,
      document.documentElement.scrollHeight - windowHeight
    )
    const scrolled = window.scrollY
    const active = gutter >= MIN_GUTTER

    // Narrow windows get no art at all; a later resize can build it.
    const built = !art
    if (!art) {
      if (!active) return
      art = buildArt()
    }

    const layoutChanged =
      built ||
      gutter !== lastGutter ||
      height !== lastHeight ||
      windowHeight !== lastWindowHeight
    const maxScrollChanged = built || maxScroll !== lastMaxScroll
    if (!layoutChanged && !maxScrollChanged) return

    const rangeChanged = built || windowHeight !== lastWindowHeight
    const gutterChanged = built || gutter !== lastGutter
    const activeChanged = built || active !== visible
    lastGutter = gutter
    lastHeight = height
    lastWindowHeight = windowHeight
    lastMaxScroll = maxScroll

    const current = art
    if (rangeChanged) {
      currentRange = range
      applyRange(range, windowHeight)
    }
    if (layoutChanged) {
      for (const side of SIDES) {
        current[side].layer.hidden = !active
        current[side].layer.style.width = `${gutter}px`
        current[side].layer.style.height = `${height}px`
      }
      if (gutterChanged) {
        applyScale(Math.min(1, gutter / ROOMY_GUTTER))
      }
    }
    if (built) {
      // Before the content, so anything the page layers on top covers it.
      main.prepend(current.left.layer, current.right.layer)
      popIn([current.left.layer, current.right.layer])
    }
    visible = active

    if (!active || still) {
      stopAnimations()
      stopFallback()
      return
    }
    if (ScrollTimeline) {
      stopFallback()
      if (rangeChanged || maxScrollChanged || activeChanged) {
        syncAnimations(maxScroll)
      }
      return
    }
    stopAnimations()
    if (rangeChanged || activeChanged) {
      startFallback()
      place(scrolled)
    }
  }

  fit()
  new ResizeObserver(fit).observe(page)
  window.addEventListener("resize", fit, { passive: true })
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
    .map((turn) => {
      const angle = (turn * Math.PI) / 180
      const sin = Math.sin(angle)
      const cos = Math.cos(angle)
      const at = (x: number, y: number) => {
        const dx = x - 12
        const dy = y - 12
        return `${round(12 + dx * cos - dy * sin)} ${round(12 + dx * sin + dy * cos)}`
      }
      return `M12 12L${at(12, 2)}M${at(9.5, 4)}L${at(12, 6.5)}L${at(14.5, 4)}`
    })
    .join("")
  return fromHtml(
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="text-muted-foreground" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${PIECE}><path d="${arms}"/></svg>`
  )
}

// Uneven on purpose: matching heights on both sides look like a frame.
const snowfall = (): Drift[] => [
  { element: snowflake(20), side: "left", top: 70, across: 0.3 },
  {
    element: looseBlock("LAB"),
    side: "left",
    top: 190,
    across: 0.62,
    tilt: -14
  },
  { element: snowflake(14), side: "left", top: 330, across: 0.2 },
  { element: snowflake(28), side: "left", top: 520, across: 0.5 },
  {
    element: looseBlock("PRJ"),
    side: "left",
    top: 700,
    across: 0.3,
    tilt: 18
  },
  { element: snowflake(16), side: "left", top: 900, across: 0.7 },
  { element: snowflake(14), side: "right", top: 40, across: 0.7 },
  {
    element: snowflake(26),
    side: "right",
    top: 150,
    across: 0.35
  },
  {
    element: looseBlock("LEC"),
    side: "right",
    top: 360,
    across: 0.65,
    tilt: 12
  },
  { element: snowflake(16), side: "right", top: 480, across: 0.25 },
  {
    element: looseBlock("SEM"),
    side: "right",
    top: 640,
    across: 0.45,
    tilt: -20
  },
  { element: snowflake(22), side: "right", top: 820, across: 0.7 }
]

const fireworks = (year: number): Drift[] => [
  {
    element: firework(["SEM", "PRJ", "SEM"], 120),
    side: "left",
    top: 50,
    across: 0.4
  },
  {
    element: firework(["TUT", "LEC", "TUT"], 64),
    side: "left",
    top: 230,
    across: 0.72
  },
  {
    element: firework(["DES", "TUT", "DES"], 88),
    side: "left",
    top: 560,
    across: 0.35
  },
  {
    element: firework(["LEC", "LAB", "LEC"], 72),
    side: "right",
    top: 110,
    across: 0.7
  },
  {
    element: firework(["PRJ", "DES", "PRJ"], 136),
    side: "right",
    top: 300,
    across: 0.45
  },
  {
    element: firework(["SEM", "LAB", "SEM"], 60),
    side: "right",
    top: 720,
    across: 0.65
  },
  {
    element: yearBlocks(year),
    side: "right",
    top: 520,
    across: 0.5
  }
]

const LOGO_ART: Record<Festival, string> = {
  christmas: `<svg viewBox="0 0 400 400" class="size-full overflow-visible" fill="none">${santaHat("/logo.webp")}</svg>`,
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
  decorateSides(() =>
    festival === "christmas" ? snowfall() : fireworks(festiveYear())
  )
}

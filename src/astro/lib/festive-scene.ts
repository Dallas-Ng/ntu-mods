// Written for size: this downloads on every first visit while a festival is on.
// Everything is one HTML string, placed by CSS and moved by one animation.
import { festiveYear, type Festival } from "@/lib/festive"

/** A drawing, its place down the pattern (0 to 1000), across (%), and tilt. */
type Piece = [html: string, top: number, across: number, tilt?: number]

/** A class type's solid colour. Follows the palette picked in Appearance. */
const colour = (type: string) => `hsl(var(--index-${type}-border))`

/** Turns [radius, degrees] points into a path, repeated around the centre. */
const spokes = (count: number, points: number[][], turn = 0) => {
  let path = ""
  for (let i = 0; i < count; i++) {
    points.forEach(([radius, degrees = 0, move], j) => {
      const angle = ((degrees + turn + (i * 360) / count) * Math.PI) / 180
      path += `${j && !move ? "L" : "M"}${(radius * Math.sin(angle)).toFixed(1)} ${(-radius * Math.cos(angle)).toFixed(1)}`
    })
  }
  return path
}

const svg = (width: number, height: number, attributes: string, body: string) =>
  `<svg width="${width}" height="${height}" fill="none" stroke-linecap="round" stroke-linejoin="round" style="scale:var(--s)" ${attributes}>${body}</svg>`

const snowflake = (size: number) =>
  svg(
    size,
    size,
    `viewBox="-12 -12 24 24" class="text-muted-foreground" stroke="currentColor" stroke-width="1.5"`,
    `<path d="${spokes(6, [[0], [10], [8.38, -17.35, 1], [5.5], [8.38, 17.35]])}"/>`
  )

/** Half strength, like the year, so it stays quieter than the content. */
const firework = (size: number, outer: string, middle: string) =>
  svg(
    size,
    size,
    `viewBox="-50 -50 100 100" opacity=".5" stroke-width="3.5"`,
    `<path stroke="${colour(outer)}" d="${spokes(12, [[9], [17], [42, 0, 1], [46]])}"/><path stroke="${colour(middle)}" d="${spokes(12, [[24], [35]], 15)}"/>`
  )

// One octal figure per row of a 3 by 5 grid, for each digit.
const DIGITS =
  "75557 26227 71747 71717 55711 74717 74757 71111 75757 75717".split(" ")

/** The year, each digit filled in like slots on the timetable grid. */
const yearBlocks = (year: number) =>
  svg(
    112,
    37,
    `viewBox="0 0 149 49" opacity=".5" stroke-width="4"`,
    [...`${year}`]
      .map((digit, position) => {
        let path = ""
        for (let i = 0; i < 15; i++) {
          // The wide round-cornered stroke gives each cell its rounded corners.
          if ((+DIGITS[+digit][(i / 3) | 0] >> (2 - (i % 3))) & 1)
            path += `M${position * 40 + (i % 3) * 10 + 2} ${((i / 3) | 0) * 10 + 2}h5v5h-5z`
        }
        const fill = colour(["tut", "lec", "sem", "prj"][position])
        return `<path fill="${fill}" stroke="${fill}" d="${path}"/>`
      })
      .join("")
  )

/** A class block that has come loose from the timetable, in either theme. */
const block = (type: string) => {
  const token = `hsl(var(--index-${type}`
  return `<b class="flex h-6 w-10 items-center justify-center rounded text-xs font-semibold uppercase" style="color:light-dark(${token}-text)),${token}-text-dark)));background:light-dark(${token}-bg)),${token}-bg-dark)/var(--index-bg-opacity-dark)))">${type}</b>`
}

// Left side, then right. Uneven on purpose: matching heights look like a frame.
const art = (festival: Festival): Piece[][] =>
  festival === "christmas"
    ? [
        [
          [snowflake(20), 70, 30],
          [block("lab"), 190, 62, -14],
          [snowflake(14), 330, 20],
          [snowflake(28), 520, 50],
          [block("prj"), 700, 30, 18],
          [snowflake(16), 900, 70]
        ],
        [
          [snowflake(14), 40, 70],
          [snowflake(26), 150, 35],
          [block("lec"), 360, 65, 12],
          [snowflake(16), 480, 25],
          [block("sem"), 640, 45, -20],
          [snowflake(22), 820, 70]
        ]
      ]
    : [
        [
          [firework(120, "sem", "prj"), 50, 40],
          [firework(64, "tut", "lec"), 230, 72],
          [firework(88, "des", "tut"), 560, 35]
        ],
        [
          [firework(72, "lec", "lab"), 110, 70],
          [firework(136, "prj", "des"), 300, 45],
          [yearBlocks(festiveYear()), 520, 50],
          [firework(60, "sem", "lab"), 720, 65]
        ]
      ]

// Drawn over the logo, in its own 400 by 400 frame. The hat is pulled over the
// box, then the top of the logo is drawn again so the chopsticks poke through.
const LOGO: Record<Festival, string> = {
  christmas: `<clipPath id="festive-hat"><path d="M145 0h51l15 88-40 6zM268 0h77v45l-42 39-67 4z"/></clipPath><g stroke="#000" stroke-width="13"><path d="M92 146C104 84 164 46 236 50c74 4 122 44 138 104l-62-36z" fill="hsl(var(--destructive))"/><path d="M95 162l204-28" stroke-width="61"/><path d="M95 162l204-28" stroke="#fff" stroke-width="35"/><circle cx="374" cy="166" r="22" fill="#fff"/></g><image href="/logo.webp" width="400" height="400" clip-path="url(#festive-hat)"/><path d="M179 93l26-4M250 87l38-2" stroke="#000" stroke-width="11"/>`,
  // Sparks at the tips of the two chopsticks.
  "new-year": `<path d="M160-80v27M107-60l17 17M93-7h27M213-60l-17 17M307-107v27M253-87l17 17M360-87l-17 17M347-33h26" stroke="hsl(var(--warning))" stroke-width="20"/>`
}

const LAYER = `<div data-festive aria-hidden="true" data-nosnippet class="pointer-events-none absolute top-0 select-none print:hidden overflow-clip" style=`

// How fast each side scrolls against the page.
const RATES = [0.88, 0.8]

export function decorate(festival: Festival) {
  const $ = document.querySelector.bind(document)
  const logo = $<HTMLElement>("[data-site-logo]")!
  logo.style.position = "relative"
  logo.insertAdjacentHTML(
    "beforeend",
    LAYER +
      `"overflow:visible">` +
      svg(
        30,
        30,
        `viewBox="0 0 400 400" class="overflow-visible"`,
        LOGO[festival]
      ) +
      "</div>"
  )

  const main = $("main")!
  const page = main.parentElement!
  // Full-width pages mark the element whose children line up with their text.
  const content = $("[data-content-edge] > *") ?? main.firstElementChild!
  const feedback = $("#feedback-heading")?.closest("section")?.firstElementChild
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches
  let sides: HTMLElement[] | undefined
  let animations: Animation[] = []

  const fit = () => {
    const { left, top } = main.getBoundingClientRect()
    // The feedback panel below can be wider than the content.
    const gutter =
      Math.min(
        content.getBoundingClientRect().left,
        feedback?.getBoundingClientRect().left ?? Infinity
      ) - left
    const height = $("body>div>footer")!.getBoundingClientRect().top - top
    // Not scrollHeight: the sides themselves can still be holding it at an old,
    // taller value.
    const maxScroll =
      page.getBoundingClientRect().bottom + scrollY - innerHeight
    // Narrower than a class block: phones never build any of it.
    const hidden = gutter < 64

    if (!sides) {
      if (hidden) return
      // Each side is a window-high box that sticks, holding a strip with the
      // pattern twice. Moving the strip by half its height is one full loop, so
      // a long page needs no more elements than a short one.
      main.insertAdjacentHTML(
        "afterbegin",
        art(festival)
          .map(
            (pieces, side) =>
              `${LAYER}"${side ? "right" : "left"}:0"><div class="sticky top-0 h-screen"><div style="will-change:transform;height:calc(200vh + 320px)">` +
              [0, 50]
                .map((half) =>
                  pieces
                    .map(
                      ([html, down, across, tilt = 0]) =>
                        `<div class="absolute" style="top:${half + down / 20}%;left:${across}%;translate:-50%;rotate:${tilt}deg">${html}</div>`
                    )
                    .join("")
                )
                .join("") +
              "</div></div></div>"
          )
          .join("")
      )
      sides = [...main.children].slice(0, 2) as HTMLElement[]
      const strips = sides.map((side) => side.firstChild!.firstChild as Element)
      if (!still) {
        // Pop in once per visit, in the same task that adds the pieces: any
        // later and they would paint first, vanish, then pop.
        try {
          if (!sessionStorage.festive) {
            for (const strip of strips)
              [...strip.children].forEach((piece, i) =>
                piece.animate(
                  { opacity: [0, 1], transform: ["scale(.6)", "none"] },
                  {
                    duration: 500,
                    delay: (i % 6) * 150,
                    easing: "ease-out",
                    fill: "backwards"
                  }
                )
              )
            sessionStorage.festive = 1
          }
        } catch {
          // Storage can be blocked: no pop-in, but the art still works.
        }
        // The browser moves the strips itself, with no code running per frame.
        // Without ScrollTimeline they stay still, as with reduced motion.
        const { ScrollTimeline } = window as unknown as {
          ScrollTimeline?: new () => AnimationTimeline
        }
        if (ScrollTimeline)
          animations = strips.map((strip) =>
            strip.animate(
              { transform: ["none", "translateY(-50%)"] },
              { fill: "both", timeline: new ScrollTimeline() }
            )
          )
      }
    }

    sides.forEach((side, i) => {
      side.hidden = hidden
      side.style.width = `${gutter}px`
      side.style.height = `${height}px`
      // Drawings shrink to fit; class blocks keep their size to stay readable.
      side.style.setProperty("--s", `${Math.min(1, gutter / 184)}`)
      animations[i]?.effect!.updateTiming({
        iterations: (maxScroll * RATES[i]) / (innerHeight + 160)
      })
    })
  }

  // Runs once on its own to start with, before the next paint.
  new ResizeObserver(fit).observe(page)
  addEventListener("resize", fit)
}

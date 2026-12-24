/**
 * Draws an article's thumbnail as SVG markup. The title carries the context, so
 * a thumbnail is one large subject that still reads when small: the piece of
 * NTUMods, or the object, the article is about. Anything else is dimmed behind
 * it, and words are kept to one or two. The slug seeds the details, so an
 * article always gets the same picture. Colours, including dark mode, are in
 * src/styles/article-thumb.css.
 *
 * To give an article its own picture, add a line to PICTURES.
 */

export interface ArticleThumbInput {
  slug: string
  category: string
}

export const THUMB_WIDTH = 304
export const THUMB_HEIGHT = 120

const CX = THUMB_WIDTH / 2
const CY = THUMB_HEIGHT / 2

// --- Seeded randomness ------------------------------------------------------

const seeded = (seed: string) => {
  let n = [...seed].reduce(
    (a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0,
    7
  )
  // mulberry32
  const next = () => {
    n = (n + 0x6d2b79f5) >>> 0
    let t = Math.imul(n ^ (n >>> 15), 1 | n)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  const int = (min: number, max: number) =>
    min + Math.floor(next() * (max - min + 1))
  return { int }
}

type Random = ReturnType<typeof seeded>

// --- SVG helpers ------------------------------------------------------------
//
// A shape takes its colour from the tone group around it: `bg` is the soft
// fill, `fg` the strong one and `ln` a line.

type Tone =
  | "primary"
  | "good"
  | "warn"
  | "bad"
  | "ink"
  | "lec"
  | "lab"
  | "sem"
  | "tut"
  | "cus"

const round = (v: number) => Math.round(v * 10) / 10

const tone = (name: Tone, ...parts: string[]) =>
  `<g class="t-${name}">${parts.join("")}</g>`

const dim = (...parts: string[]) => `<g class="dim">${parts.join("")}</g>`

const rect = (cls: string, x: number, y: number, w: number, h: number, r = 0) =>
  `<rect class="${cls}" x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" rx="${r}"/>`

const circle = (cls: string, x: number, y: number, r: number) =>
  `<circle class="${cls}" cx="${round(x)}" cy="${round(y)}" r="${round(r)}"/>`

const path = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`

/** Vertically centred on `y`. Only ever given the fixed words in this file. */
const text = (cls: string, x: number, y: number, size: number, s: string) =>
  `<text class="${cls}" x="${round(x)}" y="${round(y + size * 0.36)}" font-size="${size}">${s}</text>`

// From lucide, as used across the site. Copied, because the markup is a string.
const ICONS = {
  codeXml:
    '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>',
  trendingUp: '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  cog: '<path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/><path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/><path d="M12 2v2"/><path d="M12 22v-2"/><path d="m17 20.66-1-1.73"/><path d="M11 10.27 7 3.34"/><path d="m20.66 17-1.73-1"/><path d="m3.34 7 1.73 1"/><path d="M14 12h8"/><path d="M2 12h2"/><path d="m20.66 7-1.73 1"/><path d="m3.34 17 1.73-1"/><path d="m17 3.34-1 1.73"/><path d="m11 13.73-4 6.93"/>',
  brain:
    '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/><path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/><path d="M3.477 10.896a4 4 0 0 1 .585-.396"/><path d="M19.938 10.5a4 4 0 0 1 .585.396"/><path d="M6 18a4 4 0 0 1-1.967-.516"/><path d="M19.967 17.484A4 4 0 0 1 18 18"/>',
  feather:
    '<path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/>',
  trophy:
    '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  messageCircle: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  layers:
    '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>',
  listChecks:
    '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  compass:
    '<path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/><circle cx="12" cy="12" r="10"/>',
  search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  clock:
    '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  arrowUpRight: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  building2:
    '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  plane:
    '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  bookOpen:
    '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  briefcase:
    '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
  mousePointer2:
    '<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"/>',
  graduationCap:
    '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>'
}

type Icon = keyof typeof ICONS

/** An icon centred on a point, in the tone's colour. */
const icon = (name: Icon, x: number, y: number, size: number, cls = "ln") => {
  return `<g class="icon ${cls}" transform="translate(${round(x - size / 2)} ${round(y - size / 2)}) scale(${(size / 24).toFixed(2)})">${ICONS[name]}</g>`
}

// --- Compositions -----------------------------------------------------------

type Picture = (r: Random, slug: string) => string

/** One list row in full view, with its neighbours dimmed and cropped. */
const heroRow = (...content: string[]) =>
  dim(rect("row", 36, -16, 232, 40, 11), rect("row", 36, 96, 232, 40, 11)) +
  rect("row", 20, 32, 264, 56, 14) +
  content.join("")

const rowText = (s: string) => text("ink strong", 40, CY, 22, s)

/** A pill at the right end of the hero row. */
const rowPill = (name: Tone, s: string, w: number) =>
  tone(
    name,
    rect("bg", 270 - w, 44, w, 32, 16),
    text("fg strong mid", 270 - w / 2, CY, 16, s)
  )

/** An elective slot filled by the subject, between two empty ones. */
const slot =
  (name: Icon, colour: Tone = "primary"): Picture =>
  () =>
    dim(rect("empty", 22, 30, 60, 60, 16), rect("empty", 222, 30, 60, 60, 16)) +
    tone(
      colour,
      rect("fg", CX - 42, CY - 42, 84, 84, 22),
      icon(name, CX, CY, 46, "on-tile")
    )

/** The front card of a school's module list, the rest stacked behind it. */
const stack =
  (name: Icon, colour: Tone): Picture =>
  (r) =>
    rect("row edge", 70, 13, 164, 60, 12) +
    rect("row edge", 52, 27, 200, 60, 14) +
    rect("row edge", 34, 41, 236, 66, 16) +
    tone(colour, rect("bg", 44, 51, 46, 46, 12), icon(name, 67, 74, 28)) +
    rect("ink", 104, 61, r.int(84, 116), 9, 4.5) +
    rect("line", 104, 80, r.int(118, 146), 7, 3.5)

/** Two equal tiles, with an optional mark between them. */
const pair = (left: string, right: string, middle = "") => left + middle + right

const tile = (x: number, colour: Tone, inner: (cx: number) => string) =>
  tone(colour, rect("bg", x, 20, 104, 80, 18), inner(x + 52))

const tileText =
  (s: string, size = 26) =>
  (cx: number) =>
    text("fg strong mid", cx, CY, size, s)

/**
 * Numbered steps on a line, the current one large and named. The line runs past
 * both edges, for the wider banner on the article page.
 */
const stepper =
  (labels: string[], current: number): Picture =>
  () => {
    // Wide enough that a card shows whole steps only, never half of one.
    const gap = 84
    const x = (i: number) => CX + (i - current) * gap
    return (
      rect("track", CX, 43, 400, 6, 0) +
      tone("good", rect("fg", CX - 400, 43, 400, 6, 0)) +
      labels
        .map((_, i) => {
          if (i === current)
            return (
              circle("gap", x(i), 46, 31) +
              tone("primary", circle("fg", x(i), 46, 26)) +
              text("on-primary strong mid", x(i), 46, 26, String(i + 1))
            )
          return i < current
            ? tone("good", circle("fg", x(i), 46, 15)) +
                icon("check", x(i), 46, 18, "on-fill")
            : circle("empty solid", x(i), 46, 15) +
                text("sub strong mid", x(i), 46, 14, String(i + 1))
        })
        .join("") +
      text("ink strong mid", CX, 95, 19, labels[current])
    )
  }

/** A ring with one part filled. */
const ring = (colour: Tone, filled: number, middle: string) => {
  const radius = 40
  const length = 2 * Math.PI * radius
  return (
    circle("ring-track", CX, CY, radius) +
    tone(
      colour,
      `<circle class="ring" cx="${CX}" cy="${CY}" r="${radius}" stroke-dasharray="${round(length * filled)} ${round(length)}" transform="rotate(-90 ${CX} ${CY})"/>`,
      middle
    )
  )
}

// --- Pictures ---------------------------------------------------------------
//
// Never put a made-up fact, such as an exam time, beside a real module code.

const vacancies: Picture = (r) =>
  heroRow(
    rowText(`10${r.int(100, 899)}`),
    rowPill("good", `${r.int(2, 9)} left`, 84)
  )

const allocation: Picture = () =>
  heroRow(rowText("BDE"), rowPill("good", "Allocated", 108))

const newModule: Picture = () =>
  heroRow(
    rect("ink", 40, 46.5, 92, 9, 4.5),
    rect("line", 40, 65.5, 126, 7, 3.5),
    rect("new", 206, 44, 64, 32, 16),
    text("new-text strong mid", 238, CY, 16, "New")
  )

const portal: Picture = () =>
  heroRow(
    rowText("Login links"),
    tone("primary", icon("arrowUpRight", 258, CY, 30))
  )

const search: Picture = () =>
  heroRow(
    tone("primary", icon("search", 52, CY, 28)),
    rect("ink", 80, 55.5, 96, 9, 4.5),
    tone("primary", rect("fg", 182, 46, 3, 28, 1.5))
  )

const password: Picture = (r) => {
  const typed = r.int(6, 8)
  return heroRow(
    Array.from({ length: typed }, (_, i) =>
      circle("ink", 46 + i * 21, CY, 6)
    ).join(""),
    tone("primary", rect("fg", 40 + typed * 21, 46, 3, 28, 1.5))
  )
}

/** A large button with the pointer on it. */
const button =
  (label: string): Picture =>
  () =>
    dim(rect("row", 52, -16, 200, 40, 11), rect("row", 52, 96, 200, 40, 11)) +
    tone("primary", rect("fg", 52, 32, 200, 56, 14)) +
    text("on-primary strong mid", CX, CY, 24, label) +
    icon("mousePointer2", 236, 84, 36, "pointer")

const addDrop: Picture = () =>
  pair(
    tile(43, "good", (cx) => icon("plus", cx, CY, 50)),
    tile(157, "bad", (cx) => icon("minus", cx, CY, 50))
  )

const versus: Picture = () =>
  pair(
    tile(20, "primary", tileText("BDE")),
    tile(180, "good", tileText("Minor")),
    text("sub strong mid", CX, CY, 17, "vs")
  )

const arrow = tone("ink", icon("arrowRight", CX, CY, 26))

const transfer: Picture = () =>
  pair(
    tile(20, "cus", tileText("MOOC")),
    tile(180, "primary", tileText("BDE")),
    arrow
  )

const passGrade: Picture = () =>
  pair(
    tile(20, "warn", tileText("C", 44)),
    tile(180, "primary", tileText("P", 44)),
    arrow
  )

/** Three grades, the one to change to a pass standing out. */
const chooseGrade: Picture = () =>
  dim(
    rect("row", 18, 32, 74, 56, 14),
    text("ink strong mid", 55, CY, 26, "B+"),
    rect("row", 212, 32, 74, 56, 14),
    text("ink strong mid", 249, CY, 26, "A-")
  ) +
  tone(
    "primary",
    rect("bg", 108, 16, 88, 88, 20),
    text("fg strong mid", CX, CY, 46, "P"),
    circle("fg halo", 192, 22, 14)
  ) +
  icon("check", 192, 22, 17, "on-fill")

const results: Picture = () =>
  ["A", "B+", "A-"]
    .map((grade, i) =>
      tone(
        i === 1 ? "tut" : "lec",
        rect("bg", 22 + i * 90, i === 1 ? 15 : 25, 80, 80, 18),
        text("fg strong mid", 62 + i * 90, i === 1 ? 55 : 65, 34, grade)
      )
    )
    .join("")

/** A CGPA gauge near the top class. */
const honours: Picture = () => {
  const arc = (from: number, to: number) => {
    const at = (t: number) =>
      `${round(CX - 78 * Math.cos(Math.PI * t))} ${round(99 - 78 * Math.sin(Math.PI * t))}`
    return `M${at(from)}A78 78 0 0 1 ${at(to)}`
  }
  return (
    path("gauge-track", arc(0, 1)) +
    tone("primary", path("gauge", arc(0, 0.9))) +
    text("ink strong mid", CX, 83, 36, "4.50")
  )
}

const audit: Picture = () =>
  ring("good", 0.78, icon("graduationCap", CX, CY, 38))

const partOfDegree: Picture = () =>
  ring("primary", 0.25, text("fg strong mid", CX, CY, 24, "BDE"))

/** One degree as a bar, with the BDE part lifted out of it. */
const degreeBar: Picture = () =>
  dim(rect("row", 20, 40, 76, 40, 10), rect("row", 208, 40, 76, 40, 10)) +
  tone("primary", rect("fg", 102, 28, 100, 64, 14)) +
  text("on-primary strong mid", CX, CY, 28, "BDE")

/** Free slots beside filled ones: the electives are yours to choose. */
const openSlot: Picture = () =>
  dim(rect("row", 22, 30, 60, 60, 16), rect("row", 222, 30, 60, 60, 16)) +
  tone(
    "primary",
    rect("empty-tone", CX - 41, CY - 41, 82, 82, 22),
    icon("plus", CX, CY, 46)
  )

const languages: Picture = () =>
  (
    [
      ["\u3042", "sem", 22],
      ["\ud55c", "primary", 112],
      ["\u00e9", "lec", 202]
    ] as const
  )
    .map(([letter, colour, x]) =>
      tone(
        colour,
        rect("bg", x, 20, 80, 80, 18),
        text("fg strong mid", x + 40, CY, 42, letter)
      )
    )
    .join("")

const popular: Picture = () =>
  dim(rect("row", 56, 60, 60, 80, 12), rect("row", 188, 72, 60, 80, 12)) +
  tone("primary", rect("fg", 122, 48, 60, 90, 12), icon("trophy", CX, 25, 32)) +
  text("on-primary strong mid", CX, 78, 30, "1")

const stars: Picture = () =>
  [0, 1, 2, 3, 4]
    .map((i) =>
      icon("star", 44 + i * 54, CY, 48, i < 4 ? "star" : "star-empty")
    )
    .join("")

/** A calendar page headed with the academic year from the slug, if it has one. */
const calendar: Picture = (r, slug) => {
  const year = Number(slug.match(/ay20(\d\d)/)?.[1])
  const marked = r.int(1, 4)
  let days = ""
  for (let row = 0; row < 3; row++)
    for (let day = 0; day < 7; day++)
      if (row !== 1 || day !== marked)
        days += rect("row", 20 + day * 38.5, 54 + row * 27, 33, 22, 6)
  return (
    days +
    tone(
      "primary",
      rect("fg", 20, 10, 264, 38, 11),
      rect("fg", 18 + marked * 38.5, 79, 37, 26, 7)
    ) +
    text(
      "on-primary strong mid",
      CX,
      29,
      22,
      year ? `AY${year}/${year + 1}` : "Calendar"
    )
  )
}

/** An exam hall with one seat marked. */
const seating: Picture = (r) => {
  const row = 1
  const column = r.int(2, 4)
  let seats = ""
  for (let y = 0; y < 3; y++)
    for (let x = 0; x < 7; x++)
      if (y !== row || x !== column)
        seats += rect("row", 16 + x * 40, 7 + y * 38, 32, 30, 8)
  const cx = 32 + column * 40
  return (
    seats +
    tone("primary", rect("fg", cx - 21, CY - 20, 42, 40, 11)) +
    icon("check", cx, CY, 26, "on-fill")
  )
}

const examClock: Picture = () =>
  dim(rect("row", 20, 40, 76, 40, 11), rect("row", 208, 40, 76, 40, 11)) +
  tone("primary", circle("bg", CX, CY, 46), icon("clock", CX, CY, 58))

const campusMap: Picture = () => {
  const buildings = [
    [18, 12, 62, 30],
    [222, 12, 84, 30],
    [18, 86, 58, 60],
    [222, 94, 90, 50]
  ]
  // The road runs past both edges, for the wider banner on the article page.
  return (
    path(
      "road",
      "M-220 64H84Q98 64 98 78V130M84 64Q112 64 150 76T320 70T540 80"
    ) +
    buildings.map(([x, y, w, h]) => rect("row", x, y, w, h, 6)).join("") +
    tone(
      "primary",
      path("walk", "M44 64H84Q112 64 156 77"),
      circle("fg halo", 44, 64, 7),
      path(
        "fg",
        "M160 80c-4 -3 -19 -17 -19 -31a19 19 0 0 1 38 0c0 14 -15 28 -19 31z"
      )
    ) +
    circle("gap", 160, 49, 7)
  )
}

type Block = [label: string, colour: Tone]

const CLASSES: Block[] = [
  ["LEC", "lec"],
  ["TUT", "tut"],
  ["LAB", "lab"],
  ["SEM", "sem"]
]

const block = (
  [label, colour]: Block,
  x: number,
  y: number,
  w: number,
  h: number
) =>
  tone(
    colour,
    rect("bg", x, y, w, h, 9),
    text("fg strong", x + 11, y + 18, 17, label)
  )

/** A cropped corner of the planner. */
const planner: Picture = (r) => {
  const first = r.int(0, 3)
  return [0, 1, 2, 3]
    .map((i) => {
      const x = 14 + i * 70
      // Whole time slots, so edges either line up or clearly do not.
      const top = [8, 22, 8, 22][i]
      const split = [64, 50, 50, 64][(i + first) % 4]
      return (
        block(CLASSES[(i + first) % 4], x, top, 66, split - top + 12) +
        block(CLASSES[(i + first + 1) % 4], x, split + 16, 66, 80)
      )
    })
    .join("")
}

/** A block of your own among the classes. */
const customBlock: Picture = () =>
  dim(
    rect("row", 14, -10, 80, 66, 12),
    rect("row", 14, 62, 80, 80, 12),
    rect("row", 210, -10, 80, 88, 12),
    rect("row", 210, 84, 80, 60, 12)
  ) +
  tone(
    "cus",
    rect("bg", 100, 20, 104, 80, 14),
    text("fg strong mid", CX, CY, 30, "GYM")
  )

/** The walk between two classes. */
const walkBetween: Picture = () =>
  block(CLASSES[0], 20, 28, 84, 64) +
  block(CLASSES[1], 200, 28, 84, 64) +
  tone(
    "primary",
    path("walk", "M128 60H111M176 60H193"),
    circle("fg", CX, CY, 17)
  ) +
  icon("arrowRight", CX, CY, 20, "on-fill")

// The first match wins. An article that matches nothing gets its category's.
const PICTURES: [RegExp, Picture][] = [
  [/campus-map/, campusMap],
  [/calendar/, calendar],
  [/seating/, seating],
  [/exam/, examClock],
  [/honours/, honours],
  [/results-release-date-check/, results],
  [/fgo-optimiser/, chooseGrade],
  [/fgo/, passGrade],
  [/audit/, audit],
  [/vs-minor/, versus],
  [/count-towards/, partOfDegree],
  [/what-is-a-bde/, degreeBar],
  [/unrestricted/, openSlot],
  [/password/, password],
  [/ntulearn/, button("Log in")],
  [/stars-guide/, button("Register")],
  [/portal|links/, portal],
  [/add-drop/, addDrop],
  [/allocation-results/, allocation],
  [/mooc/, transfer],
  [/language/, languages],
  [/whats-new/, newModule],
  [/custom/, customBlock],
  [/redesign/, walkBetween],
  [/timetable/, planner],
  [
    /registration/,
    stepper(["Degree Audit", "STARS", "BDE results", "Add/Drop"], 1)
  ],
  [
    /how-to-bid/,
    stepper(["Shortlist", "Register", "Allocation", "Add/Drop"], 2)
  ],
  [/how-to-plan/, slot("listChecks", "lec")],
  [/selection/, slot("compass", "lec")],
  [/catalogue/, search],
  [/most-popular/, popular],
  [/easy/, slot("feather")],
  [/bde-list/, slot("layers")],
  [/hp1000/, slot("brain")],
  [/bde-for-computing/, slot("codeXml")],
  [/bde-for-business/, slot("trendingUp")],
  [/bde-for-engineering/, slot("cog")],
  [/best-cc/, stars],
  [/cc-modules/, slot("messageCircle", "tut")],
  [/business-modules/, stack("briefcase", "sem")],
  [/cee/, stack("building2", "tut")],
  [/eee/, stack("zap", "lec")],
  [/mae/, stack("plane", "lab")],
  [/humanities/, stack("bookOpen", "cus")]
]

/** For an article that no pattern matches. */
const CATEGORIES: Record<string, Picture> = {
  BDE: slot("plus"),
  "Module Planning": stack("bookOpen", "lec"),
  STARS: vacancies,
  "Common Core": slot("messageCircle", "tut"),
  General: portal,
  "Timetable Planning": planner
}

export const THUMB_CATEGORIES = Object.keys(CATEGORIES)

/** A category that is not listed looks like General. */
export const drawArticleThumb = ({ slug, category }: ArticleThumbInput) => {
  const fallback = Object.hasOwn(CATEGORIES, category)
    ? CATEGORIES[category]
    : CATEGORIES.General
  const draw = PICTURES.find(([pattern]) => pattern.test(slug))?.[1] ?? fallback
  return draw(seeded(slug), slug)
}

/**
 * The social cards, 1200x630, as plain element trees for Satori. Pure: data in,
 * tree out, no filesystem, so a script or a Worker can draw them.
 *
 * Satori lays out with flexbox only, and every element with more than one child
 * needs `display: flex`. Sizes are pixels on the finished image. Colours are
 * the site's dark theme (src/styles/globals.css).
 */

import { TIMETABLE_STYLE_PRESETS } from "@/config/appearance-settings"
import { MONTHS } from "@/lib/format"
import { TRUN_DAY_MAP } from "@/lib/module-constants"
import type { WeekKind } from "@/lib/academic-calendar-days"
import { getIndexType } from "@/lib/get-index-type"
import { ownSessions } from "@/lib/own-sessions"

export const CARD_WIDTH = 1200
export const CARD_HEIGHT = 630
/** Space kept clear at the edges; the generator fails a card that enters it. */
export const CARD_MARGIN = 40

export type Style = Record<string, string | number>
export interface CardNode {
  type: string
  key: null
  props: {
    style: Style
    children?: CardChild | CardChild[]
    [k: string]: unknown
  }
}
export type CardChild = CardNode | string

export const el = (
  style: Style,
  children?: CardChild | CardChild[],
  type = "div",
  props: Record<string, unknown> = {}
): CardNode => ({
  type,
  key: null,
  props: {
    ...props,
    style: { display: "flex", boxSizing: "border-box", ...style },
    children
  }
})

export const INK = "hsl(210, 40%, 98%)"
export const MUTED = "hsl(215, 20%, 65%)"
export const PANEL = "hsl(217, 33%, 12%)"
export const PAPER = "hsl(222, 84%, 5%)"
export const LINE = "hsl(217, 33%, 22%)"
export const BLUE = "hsl(217, 91%, 60%)"

/** One line that ends in an ellipsis instead of running past its box. */
export const ONE_LINE: Style = {
  display: "block",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap"
}

interface FrameInput {
  title: string
  /** Facts under the title, set apart by space. */
  facts: string[]
  /** Data URI of public/logo.png. */
  logo: string
  titleSize?: number
  /** Two title lines of about the same length, for titles that are sentences. */
  balanceTitle?: boolean
  /** A logo before the title, 58px. */
  mark?: CardNode
  /** Where the body sits in the space under the header. */
  align?: "center" | "flex-start"
  body: CardNode[]
}

export function frame({
  title,
  facts,
  logo,
  titleSize = 58,
  balanceTitle = false,
  mark,
  align = "flex-start",
  body
}: FrameInput) {
  return el(
    {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      padding: "42px 64px 44px",
      flexDirection: "column",
      backgroundColor: PAPER,
      color: INK,
      fontFamily: "Inter",
      fontWeight: 500
    },
    [
      el({ justifyContent: "space-between", alignItems: "flex-start" }, [
        // Stops well short of the logo, or a full line reads on into "NTUMods".
        el({ flexDirection: "column", width: 760 }, [
          el({ alignItems: "center" }, [
            ...(mark ? [el({ marginRight: 18 }, [mark])] : []),
            el(
              {
                display: "block",
                width: mark ? 684 : 760,
                fontSize: titleSize,
                fontWeight: 700,
                lineHeight: 1.15,
                letterSpacing: titleSize * -0.03,
                lineClamp: 2,
                ...(balanceTitle ? { textWrap: "balance" } : {})
              },
              title
            )
          ]),
          el(
            { marginTop: 6, fontSize: 28, color: MUTED },
            facts.map((fact) => el({ marginRight: 36 }, fact))
          )
        ]),
        el({ alignItems: "center", fontSize: 32, fontWeight: 700 }, [
          el({ width: 58, height: 58, marginRight: 6 }, undefined, "img", {
            src: logo,
            width: 58,
            height: 58
          }),
          "NTUMods"
        ])
      ]),
      el(
        {
          flexGrow: 1,
          flexDirection: "column",
          justifyContent: align,
          marginTop: align === "center" ? 20 : 30
        },
        body
      )
    ]
  )
}

/** "3.0" -> "3 AU"; "1.5" -> "1.5 AU". */
export const auLabel = (au: string) => `${Number(au)} AU`

// Modules

export const hsl = (token: string, alpha = "1") =>
  `hsla(${token.split(" ").join(", ")}, ${alpha})`
const { colors, opacity } = TIMETABLE_STYLE_PRESETS.classic
/** Each class type's colours on the dark timetable, by "LEC". */
export const TYPE_COLOURS: Record<string, [background: string, text: string]> =
  Object.fromEntries(
    Object.entries(colors).map(([type, colour]) => [
      type.toUpperCase(),
      [hsl(colour.bgDark, opacity), hsl(colour.textDark)]
    ])
  )
const OTHER_TYPE: [string, string] = [PANEL, INK]
/** By NTU's day number: 1 is Monday. */
export const DAYS = ["", ...Object.values(TRUN_DAY_MAP)]

const MAX_INDEXES = 3
const MAX_SESSIONS = 2

export interface ModuleCardInput {
  code: string
  title: string
  au: string
  /** One line of text, "" when NTU gives none. */
  description: string
  prerequisites: string[]
  /** "AY2024/25 Semester 1" when the module is not running now, else null. */
  lastOffered: string | null
  /** Named on a single semester's card: "AY2024/25 Semester 1". */
  semester?: string
  exam: { date: string; start_time: string } | null
  indexes: Record<string, Index[]>
  logo: string
}

const session = (s: Index) => {
  const type = getIndexType(s.type)
  const [backgroundColor, color] = TYPE_COLOURS[type] ?? OTHER_TYPE
  const timed = Boolean(s.time && DAYS[s.day])
  return el({ alignItems: "center", width: 372 }, [
    el(
      {
        backgroundColor,
        color,
        borderRadius: 99,
        width: 80,
        justifyContent: "center",
        padding: "4px 0",
        fontSize: 24
      },
      type
    ),
    ...(timed
      ? [el({ width: 78, marginLeft: 18 }, DAYS[s.day]), el({}, s.time)]
      : [el({ marginLeft: 18, color: MUTED }, "No fixed time")])
  ])
}

const headCell = { color: INK, fontWeight: 700, fontSize: 26 }

function indexTable(indexes: Record<string, Index[]>, rowHeight: number) {
  const keys = Object.keys(indexes)
  const own = ownSessions(indexes)
  // An index with nothing of its own shows the classes it shares instead.
  for (const key of keys) {
    if (own[key].length === 0) {
      own[key] = ownSessions({ [key]: indexes[key] })[key]
    }
  }
  // CC0001's first dozen indexes all meet on Tuesday night; three identical rows
  // say nothing, so indexes with different classes go first.
  const classes = new Set<string>()
  const distinct = keys.filter((key) => {
    const times = own[key].map((s) => `${s.type}${s.day}${s.time}`).join()
    if (classes.has(times)) return false
    classes.add(times)
    return true
  })
  const shown = [...new Set([...distinct, ...keys])]
    .slice(0, MAX_INDEXES)
    .sort()
  const row = (first: CardNode, second: CardNode, style: Style = {}) =>
    el({ height: rowHeight, alignItems: "center", ...style }, [
      el({ width: 150, paddingLeft: 24 }, [first]),
      el(
        {
          flexGrow: 1,
          height: "100%",
          alignItems: "center",
          paddingLeft: 24,
          borderLeft: `2px solid ${LINE}`
        },
        [second]
      )
    ])
  return el(
    {
      flexDirection: "column",
      border: `2px solid ${LINE}`,
      borderRadius: 24,
      overflow: "hidden",
      fontSize: 28
    },
    [
      row(el(headCell, "Index"), el(headCell, "Classes"), {
        height: 56,
        backgroundColor: PANEL
      }),
      ...shown.map((key) => {
        const sessions = own[key]
        const extra = sessions.length - MAX_SESSIONS
        return row(
          el({ fontWeight: 700 }, key),
          sessions.length === 0
            ? el({ color: MUTED }, "No fixed time")
            : el({ alignItems: "center" }, [
                ...sessions.slice(0, MAX_SESSIONS).map(session),
                ...(extra > 0 ? [el({ color: MUTED }, `+${extra} more`)] : [])
              ]),
          { borderTop: `2px solid ${LINE}` }
        )
      })
    ]
  )
}

const CODE = "[A-Z]{2,3}\\d{2,4}[A-Z]?"
const SENTENCE_WORD = /\b(read|take|taking|reading|completed|replace)$/i

/**
 * What a prerequisite asks for, from NTU's text. The code comes last, after an
 * optional note: "Year 3 standing AB1501 (Corequisite)". A long note says who
 * may register, so only its code is kept.
 */
function prerequisiteParts(text: string, own: string) {
  const plain = text
    .replace(/\s*\(.*$/, "")
    .replace(/^pre-?requisites?\b[\s:]*/i, "")
    .trim()
  const [, note = plain, code = ""] =
    new RegExp(`^(.*?)\\s*\\b(${CODE})$`).exec(plain) ??
    new RegExp(`^()(${CODE}) applicable to `).exec(plain) ??
    []
  const sentence = (code && code === own) || SENTENCE_WORD.test(note)
  return [
    note.length <= 24 && !sentence ? note.replace(/[.,;:]+$/, "") : "",
    sentence ? "" : code
  ].filter(Boolean)
}

/** "Year 3 standing, AB1501", each once. */
export function prerequisiteLabel(
  prerequisites: string[],
  max: number,
  own = ""
) {
  if (prerequisites.length === 0) return "None listed"
  const parts = [
    ...new Set(prerequisites.flatMap((text) => prerequisiteParts(text, own)))
  ]
  if (parts.length === 0) return "See the module page"
  const extra = parts.length - max
  return parts.slice(0, max).join(", ") + (extra > 0 ? ` +${extra} more` : "")
}

/** The height of one. */
const FACT_BOX = 98

const factBox = (
  label: string,
  value: string,
  width: number,
  height = FACT_BOX
) =>
  el(
    {
      flexDirection: "column",
      justifyContent: "center",
      width,
      height,
      padding: "0 28px",
      backgroundColor: PANEL,
      borderRadius: 24
    },
    [
      el({ fontSize: 24, color: MUTED }, label),
      el({ ...ONE_LINE, marginTop: 2, fontSize: 28, width: width - 56 }, value)
    ]
  )

const factRow = (boxes: CardNode[]) =>
  el({ marginTop: 16, justifyContent: "space-between" }, boxes)

const DESCRIPTION_LINE = 36

/**
 * The height under a header with a 38px title, 44px less when it has two lines.
 * 34 characters always fit on one line; a longer title counts as two, which
 * only leaves more space.
 */
export const bodySpace = (title: string) => (title.length <= 34 ? 430 : 386)

const descriptionLines = (text: string, title: string, used: number) => {
  const lines = Math.floor((bodySpace(title) - used - 24) / DESCRIPTION_LINE)
  return text && lines >= 2 ? lines : 0
}

/**
 * The course description in whatever height is left under the boxes, cut at a
 * whole line. Nothing when fewer than two lines fit.
 */
function descriptionBlock(text: string, title: string, used: number) {
  const lines = descriptionLines(text, title, used)
  if (lines === 0) return []
  return [
    el(
      {
        display: "block",
        lineClamp: lines,
        marginTop: 24,
        fontSize: 26,
        lineHeight: `${DESCRIPTION_LINE}px`,
        color: MUTED
      },
      text
    )
  ]
}

export function moduleCard(input: ModuleCardInput) {
  const { code, exam, lastOffered, indexes, logo } = input
  // NTU writes "Change:Conceptual,Analytical", which cannot wrap.
  const title = `${code} ${input.title.replace(/([:,])(?=[A-Za-z])/g, "$1 ")}`
  const au = auLabel(input.au)
  const count = Object.keys(indexes).length
  // Older semesters have no exam data, which is not the same as no exam.
  const showExam = Boolean(exam || !input.semester)
  const card = {
    title,
    titleSize: 38,
    logo
  }
  if (lastOffered) {
    return frame({
      ...card,
      facts: ["Not offered this semester"],
      body: [
        el({ justifyContent: "space-between" }, [
          factBox("Last offered", lastOffered, 528),
          factBox("Academic units", au, 528)
        ]),
        factRow([
          factBox(
            "Prerequisites",
            prerequisiteLabel(input.prerequisites, 6, code),
            1072
          )
        ]),
        ...descriptionBlock(input.description, title, 2 * FACT_BOX + 16)
      ]
    })
  }
  const rows = Math.min(count, MAX_INDEXES)
  const used = (count > 0 ? 60 + 64 * rows : 0) + 16 + FACT_BOX
  // Without a description the rows and boxes share the space it would take.
  const spare = descriptionLines(input.description, title, used)
    ? 0
    : Math.min(20, Math.floor((bodySpace(title) - used) / (rows + 1)))
  const box = FACT_BOX + spare
  return frame({
    ...card,
    facts: [
      ...(input.semester ? [input.semester] : []),
      au,
      ...(count > 0 ? [`${count} ${count === 1 ? "index" : "indexes"}`] : [])
    ],
    body: [
      ...(count > 0 ? [indexTable(indexes, 64 + spare)] : []),
      factRow([
        ...(showExam
          ? [
              factBox(
                "Exam",
                exam
                  ? `${exam.date.replace(/ \d{4}$/, "")}, ${exam.start_time}`
                  : "None listed",
                380,
                box
              )
            ]
          : []),
        factBox(
          "Prerequisites",
          prerequisiteLabel(input.prerequisites, showExam ? 4 : 6, code),
          showExam ? 676 : 1072,
          box
        )
      ]),
      ...descriptionBlock(input.description, title, used)
    ]
  })
}

// Lists

export interface ListRow {
  code: string
  title: string
  au: string
  /** Left out of the row when empty. */
  faculty: string
}

/** `count` rows spread across the list, never two with the same title. */
export function spreadRows<T extends { title: string }>(rows: T[], count = 5) {
  const seen = new Set<string>()
  const unique = rows.filter((row) => {
    const key = row.title.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (unique.length <= count) return unique
  return Array.from(
    { length: count },
    (_, i) => unique[Math.floor(((i + 0.5) * unique.length) / count)]
  )
}

const listPanel = (rows: ListRow[], matched = "") =>
  el(
    {
      flexDirection: "column",
      backgroundColor: PANEL,
      borderRadius: 24,
      overflow: "hidden",
      fontSize: 26
    },
    rows.map((row, i) =>
      el(
        {
          alignItems: "center",
          height: 80,
          padding: "0 28px",
          borderTop: i === 0 ? "none" : `3px solid ${PAPER}`
        },
        [
          el({ width: 140, color: MUTED }, [
            ...(matched ? [el({ color: INK, fontWeight: 700 }, matched)] : []),
            row.code.slice(matched.length)
          ]),
          el(
            {
              ...ONE_LINE,
              width: row.faculty ? 694 : 798
            },
            row.title
          ),
          el(
            {
              width: 78,
              justifyContent: "flex-end",
              color: MUTED,
              fontSize: 24
            },
            auLabel(row.au)
          ),
          ...(row.faculty
            ? [
                el(
                  {
                    width: 104,
                    justifyContent: "flex-end",
                    color: MUTED,
                    fontSize: 24
                  },
                  row.faculty
                )
              ]
            : [])
        ]
      )
    )
  )

export const listCard = (input: {
  title: string
  facts: string[]
  rows: ListRow[]
  logo: string
}) => frame({ ...input, body: [listPanel(input.rows)] })

/** The outlined box above a panel: a search, or an API request. */
export const inputBar = (children: CardChild[]) =>
  el(
    {
      alignItems: "center",
      height: 68,
      marginBottom: 16,
      padding: "0 24px",
      border: `3px solid ${BLUE}`,
      borderRadius: 20,
      fontSize: 30
    },
    children
  )

/** A Lucide icon, from its shapes. */
export const icon = (
  size: number,
  shapes: CardNode[],
  style: Style = {},
  colour = MUTED,
  strokeWidth = 2
) =>
  el(style, shapes, "svg", {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: colour,
    strokeWidth,
    strokeLinecap: "round",
    strokeLinejoin: "round"
  })
export const stroke = (d: string) => el({}, undefined, "path", { d })

/** The /mods card: a search in progress above its first results. */
export const searchCard = (input: {
  title: string
  facts: string[]
  query: string
  rows: ListRow[]
  logo: string
}) =>
  frame({
    ...input,
    body: [
      inputBar([
        icon(
          30,
          [
            el({}, undefined, "circle", { cx: 11, cy: 11, r: 8 }),
            stroke("m21 21-4.3-4.3")
          ],
          { marginRight: 18 }
        ),
        input.query
      ]),
      listPanel(input.rows, input.query)
    ]
  })

/** The /topics card: the four largest topics as tiles. */
export const tilesCard = (input: {
  title: string
  facts: string[]
  tiles: { name: string; summary: string; count: number }[]
  logo: string
}) => {
  const tile = (t: (typeof input.tiles)[number]) =>
    el(
      {
        flexDirection: "column",
        width: 528,
        height: 194,
        padding: "22px 28px",
        backgroundColor: PANEL,
        borderRadius: 24
      },
      [
        el({ fontSize: 32, fontWeight: 700 }, t.name),
        el(
          {
            display: "block",
            lineClamp: 2,
            width: 464,
            marginTop: 8,
            fontSize: 24,
            lineHeight: 1.25,
            color: MUTED
          },
          t.summary
        ),
        el({ flexGrow: 1 }),
        el({ fontSize: 26 }, `${t.count} modules`)
      ]
    )
  const pair = (a: number) =>
    el(
      { justifyContent: "space-between", marginBottom: a === 0 ? 16 : 0 },
      input.tiles.slice(a, a + 2).map(tile)
    )
  return frame({ ...input, body: [pair(0), pair(2)] })
}

/** The /links card: the first six portals, as on the page. */
export const linksCard = (input: {
  title: string
  facts: string[]
  links: { name: string; desc: string }[]
  logo: string
}) => {
  const tile = (link: { name: string; desc: string }) =>
    el(
      {
        flexDirection: "column",
        width: 528,
        height: 124,
        padding: "14px 28px",
        backgroundColor: PANEL,
        borderRadius: 24
      },
      [
        el({ justifyContent: "space-between", alignItems: "center" }, [
          el({ fontSize: 32, fontWeight: 700 }, link.name),
          icon(28, [stroke("M7 7h10v10"), stroke("M7 17 17 7")])
        ]),
        el(
          {
            display: "block",
            lineClamp: 2,
            width: 440,
            marginTop: 2,
            fontSize: 22,
            lineHeight: 1.2,
            color: MUTED
          },
          // The first sentence is what the portal is for.
          link.desc.split(". ")[0]
        )
      ]
    )
  return frame({
    ...input,
    body: [0, 2, 4].map((from) =>
      el(
        { justifyContent: "space-between", marginBottom: from === 4 ? 0 : 16 },
        input.links.slice(from, from + 2).map(tile)
      )
    )
  })
}

// Exams

export interface ExamDay {
  /** "Mon" */
  weekday: string
  /** "26 Apr" */
  date: string
  exams: number
}

/** The /exams card: the exam period week by week, busier days brighter. */
export const examsCard = (input: {
  title: string
  facts: string[]
  /** Monday to Friday, or to Saturday when some exams are on one. */
  weeks: ExamDay[][]
  logo: string
}) => {
  const { weeks } = input
  const GAP = 14
  const columns = weeks[0].length
  const width = Math.floor((1072 - GAP * (columns - 1)) / columns)
  const height = Math.min(
    196,
    Math.floor((404 - GAP * (weeks.length - 1)) / weeks.length)
  )
  const tall = height > 150
  const counts = weeks.flat().flatMap((d) => d.exams || [])
  const least = Math.min(...counts)
  const range = Math.max(...counts) - least || 1
  const tile = ({ weekday, date, exams }: ExamDay) => {
    const busy = 0.2 + (0.4 * (exams - least)) / range
    return el(
      {
        flexDirection: "column",
        justifyContent: "space-between",
        width,
        height,
        padding: tall ? "18px 22px" : "10px 18px",
        backgroundColor:
          exams > 0 ? `hsla(217, 91%, 60%, ${busy.toFixed(2)})` : PANEL,
        borderRadius: 24
      },
      [
        el(
          {
            justifyContent: "space-between",
            fontSize: columns > 5 ? 20 : 24,
            color: exams > 0 ? INK : MUTED
          },
          [el({}, weekday), el({}, date)]
        ),
        ...(exams > 0
          ? [
              el(
                tall ? { flexDirection: "column" } : { alignItems: "baseline" },
                [
                  el(
                    {
                      fontSize: tall ? 68 : 44,
                      fontWeight: 700,
                      lineHeight: 1.1,
                      letterSpacing: -1.5
                    },
                    String(exams)
                  ),
                  el(
                    { marginLeft: tall ? 0 : 10, fontSize: 24 },
                    exams === 1 ? "exam" : "exams"
                  )
                ]
              )
            ]
          : [])
      ]
    )
  }
  return frame({
    ...input,
    body: weeks.map((week, i) =>
      el(
        { justifyContent: "space-between", marginTop: i === 0 ? 0 : GAP },
        week.map(tile)
      )
    )
  })
}

// Timetable

/** The /timetable card: a planned week, coloured by class type. */
export const timetableCard = (input: {
  title: string
  facts: string[]
  /** `day` 1 is Monday; `start` and `end` are minutes after midnight. */
  blocks: {
    code: string
    type: string
    venue: string
    day: number
    start: number
    end: number
  }[]
  /** First and last hour of the grid. */
  hours: { from: number; to: number }
  logo: string
}) => {
  const { hours } = input
  const TIMES = 72
  const DAY = 200
  const HEAD = 38
  const HOUR = Math.floor((404 - HEAD) / (hours.to - hours.from))
  const count = hours.to - hours.from
  const top = (minute: number) =>
    HEAD + Math.round(((minute - hours.from * 60) / 60) * HOUR)
  const at = (left: number, y: number, style: Style, child?: CardChild) =>
    el({ position: "absolute", left, top: y, ...style }, child && [child])
  return frame({
    ...input,
    body: [
      el(
        {
          position: "relative",
          width: 1072,
          height: HEAD + HOUR * count,
          backgroundColor: PANEL,
          borderRadius: 24,
          overflow: "hidden",
          fontSize: 20
        },
        [
          ...DAYS.slice(1, 6).flatMap((day, i) => [
            at(TIMES + i * DAY, 0, {
              width: 2,
              height: HEAD + HOUR * count,
              backgroundColor: LINE
            }),
            at(
              TIMES + i * DAY,
              0,
              {
                width: DAY,
                height: HEAD,
                alignItems: "center",
                justifyContent: "center"
              },
              day
            )
          ]),
          ...Array.from({ length: count }, (_, i) => [
            at(0, HEAD + i * HOUR, {
              width: 1072,
              height: 2,
              backgroundColor: LINE
            }),
            at(
              0,
              HEAD + i * HOUR + 6,
              {
                width: TIMES - 12,
                justifyContent: "flex-end",
                fontSize: 18,
                color: MUTED
              },
              `${String(hours.from + i).padStart(2, "0")}00`
            )
          ]).flat(),
          ...input.blocks.map((b) => {
            const [backgroundColor, color] = TYPE_COLOURS[b.type] ?? OTHER_TYPE
            const height = top(b.end) - top(b.start) - 4
            return at(
              TIMES + (b.day - 1) * DAY + 6,
              top(b.start) + 3,
              {
                flexDirection: "column",
                width: DAY - 10,
                height,
                padding: height > 50 ? "8px 12px" : "5px 12px",
                // Over the panel's colour, or the grid shows through.
                backgroundColor: PANEL,
                backgroundImage: `linear-gradient(${backgroundColor}, ${backgroundColor})`,
                borderRadius: 10
              },
              el({ flexDirection: "column", lineHeight: 1.25 }, [
                el({ color, fontWeight: 700 }, `${b.code} ${b.type}`),
                ...(height > 50 ? [el({ fontSize: 18 }, b.venue)] : [])
              ])
            )
          })
        ]
      )
    ]
  })
}

// Calendar

export const GREEN = "hsl(152, 60%, 58%)"
const BANDS: Partial<Record<WeekKind, string>> = {
  recess: "hsla(43, 90%, 62%, 0.35)",
  exams: "hsla(0, 72%, 62%, 0.4)"
}
export interface CalendarCardInput {
  title: string
  facts: string[]
  /** ISO date. */
  today: string
  months: {
    /** 1 to 12. */
    month: number
    /** Monday to Sunday; null where the day is in another month. */
    weeks: { kind?: WeekKind; days: (string | null)[] }[]
  }[]
  /** ISO dates of the days without classes. */
  holidays: Set<string>
  logo: string
}

/**
 * The /calendar card: three months marked the way the page marks them, over a
 * legend of only the marks they contain.
 */
export const calendarCard = (input: CalendarCardInput) => {
  const { today, months, holidays } = input
  const box = { width: 42, height: 39 }
  const centred = { alignItems: "center", justifyContent: "center" }
  const cell = (style: Style, child: CardChild = "") =>
    el({ ...box, ...centred, ...style }, [child])

  const dayCell = (
    day: string | null,
    i: number,
    { kind, days }: CalendarCardInput["months"][number]["weeks"][number]
  ) => {
    if (!day) return cell({})
    const text = String(Number(day.slice(8)))
    const band = kind && BANDS[kind]
    const left = band && !days[i - 1] ? 10 : 0
    const right = band && !days[i + 1] ? 10 : 0
    const bandStyle = {
      backgroundColor: band ?? "transparent",
      borderRadius: `${left}px ${right}px ${right}px ${left}px`
    }
    if (day === today) {
      return cell(
        bandStyle,
        el(
          {
            ...centred,
            width: 39,
            height: 39,
            backgroundColor: INK,
            borderRadius: 20,
            color: PAPER,
            fontWeight: 700
          },
          text
        )
      )
    }
    if (holidays.has(day)) {
      return cell(
        {
          backgroundColor: GREEN,
          borderRadius: 10,
          color: PAPER,
          fontWeight: 700
        },
        text
      )
    }
    // Weekends and days outside a semester are quieter, as on the page.
    const quiet = !band && (i > 4 || !kind)
    return cell({ ...bandStyle, color: quiet ? MUTED : INK }, text)
  }

  const month = ({
    month: number,
    weeks
  }: CalendarCardInput["months"][number]) =>
    el(
      {
        flexDirection: "column",
        width: 346,
        height: 350,
        padding: "14px 26px",
        backgroundColor: PANEL,
        borderRadius: 24,
        fontSize: 22
      },
      [
        el({ fontSize: 28, fontWeight: 700 }, MONTHS[number - 1]),
        el(
          { marginTop: 2, color: MUTED },
          [..."MTWTFSS"].map((day) => cell({}, day))
        ),
        ...weeks.map((week) =>
          el(
            { marginTop: 2 },
            week.days.map((day, i) => dayCell(day, i, week))
          )
        )
      ]
    )

  const weeks = months.flatMap((m) => m.weeks)
  const legend: [label: string, colour: string, shown: boolean][] = [
    ["Today", INK, true],
    ["Recess", BANDS.recess!, weeks.some((w) => w.kind === "recess")],
    ["Revision and exams", BANDS.exams!, weeks.some((w) => w.kind === "exams")],
    [
      "Public holiday",
      GREEN,
      weeks.some((w) => w.days.some((d) => d && d !== today && holidays.has(d)))
    ]
  ]
  return frame({
    ...input,
    body: [
      el({ justifyContent: "space-between" }, months.map(month)),
      el(
        { marginTop: 18, fontSize: 24, color: MUTED },
        legend
          .filter(([, , shown]) => shown)
          .map(([label, backgroundColor]) =>
            el({ alignItems: "center", marginRight: 36 }, [
              el({
                width: 22,
                height: 22,
                marginRight: 12,
                backgroundColor,
                borderRadius: label === "Today" ? 11 : 6
              }),
              label
            ])
          )
      )
    ]
  })
}

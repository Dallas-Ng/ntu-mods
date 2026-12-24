/**
 * The designs of the developer pages' social cards, one per kind of page. Only
 * drawn at build time, so they stay out of the Worker's src/lib/og/cards.ts.
 */

import { readFile } from "node:fs/promises"
import type { Font } from "satori/standalone"

import {
  CLAUDE_COLOUR,
  ClaudeIcon,
  CursorIcon,
  OpenAIIcon,
  VSCodeIcon
} from "@/components/brand-icons"
import {
  BLUE,
  DAYS,
  el,
  frame,
  GREEN,
  icon,
  INK,
  inputBar,
  LINE,
  MUTED,
  ONE_LINE,
  PANEL,
  PAPER,
  stroke,
  TYPE_COLOURS,
  type CardChild,
  type CardNode,
  type Style
} from "@/lib/og/cards"
import type { TimetableBlock } from "./sample-timetable"

const fontFile = (name: string) =>
  readFile(new URL(`./fonts/${name}`, import.meta.url))

/** Fonts only these cards use, made by make-fonts.py. */
export const docsFonts = async (): Promise<Font[]> => [
  { name: "Mono", data: await fontFile("mono-500.ttf"), weight: 500 },
  { name: "Serif", data: await fontFile("serif-400.ttf"), weight: 400 }
]
export const MONO = { fontFamily: "Mono", whiteSpace: "pre" }

const CODE = TYPE_COLOURS.TUT[1]
export const YELLOW = "hsl(43, 90%, 62%)"
export const RED = "hsl(0, 72%, 62%)"
export const WIDTH = 1072
/** The space under a header with a one-line title. */
export const HEIGHT = 404
export const GAP = 16

export interface Header {
  title: string
  facts: string[]
  logo: string
  mark?: CardNode
}

export const bold = (text: string, style: Style = {}) =>
  el({ fontWeight: 700, ...style }, text)
export const column = (style: Style, children: CardNode[]) =>
  el({ flexDirection: "column", ...style }, children)
export const panel = (style: Style, children: CardNode[]) =>
  column(
    {
      backgroundColor: PANEL,
      borderRadius: 24,
      padding: "20px 28px",
      ...style
    },
    children
  )
export const at = (
  left: number,
  top: number,
  style: Style,
  children?: CardChild[]
) => el({ position: "absolute", left, top, ...style }, children)
export const card = (header: Header, body: CardNode[], align?: "center") =>
  frame({ ...header, align: align ?? "flex-start", body })

const tagged = (tag: string, text: string) => [
  bold(tag, { marginRight: 18, color: BLUE }),
  barText(text)
]

export const codeLines = (code: string, size: number, colour = CODE) =>
  code.split("\n").map((line) =>
    el(
      {
        ...MONO,
        height: Math.round(size * 1.6),
        fontSize: size,
        color: line.trimStart().startsWith("//") ? MUTED : colour
      },
      line
    )
  )

const codePanel = (code: string, style: Style = {}, size = 24) =>
  panel(style, codeLines(code, size))

const barText = (text: string) => el({ ...MONO, fontSize: 26 }, text)

/** A request, command or file name above code. */
export const codeCard = (
  input: Header & { tag?: string; bar: string; code: string }
) =>
  card(input, [
    inputBar(input.tag ? tagged(input.tag, input.bar) : [barText(input.bar)]),
    codePanel(input.code, { height: HEIGHT - 84 })
  ])

/** Two pieces of code side by side: what you send and what comes back. */
export const exchangeCard = (
  input: Header & {
    tag: string
    bar: string
    sides: { label: string; code: string }[]
  }
) =>
  card(input, [
    inputBar(tagged(input.tag, input.bar)),
    el(
      { justifyContent: "space-between" },
      input.sides.map(({ label, code }) =>
        panel({ width: 528, height: 318 }, [
          el({ marginBottom: 8, fontSize: 24, color: MUTED }, label),
          codePanel(code, { padding: 0 }, 21)
        ])
      )
    )
  ])

export interface Exchange {
  question: string
  tool: string
  answer: string
}

const bubble = (text: string, style: Style = {}) =>
  el(
    {
      display: "block",
      padding: "14px 30px",
      backgroundColor: PANEL,
      borderRadius: 32,
      fontSize: 34,
      ...style
    },
    text
  )

// The assistants NTUMods works in, drawn after their own dark windows.

const brand = (
  Icon: (props: object) => { props: { d: string } },
  size: number,
  colour: string
) =>
  el({}, [el({}, undefined, "path", { d: Icon({}).props.d })], "svg", {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: colour
  })

const VSCODE_BLUE = "#007ACC"
export const claudeMark = (size = 54) => brand(ClaudeIcon, size, CLAUDE_COLOUR)
export const openaiMark = (size = 54) => brand(OpenAIIcon, size, INK)
export const cursorMark = (size = 54) => brand(CursorIcon, size, INK)
export const vscodeMark = (size = 54) => brand(VSCodeIcon, size, VSCODE_BLUE)

const PLUS = ["M5 12h14", "M12 5v14"]
const SEND = ["m5 12 7-7 7 7", "M12 19V5"]
const CHEVRON = ["m9 18 6-6-6-6"]
const TICK = ["M20 6 9 17l-5-5"]
export const glyph = (
  paths: string[],
  size: number,
  colour: string,
  strokeWidth = 2
) => icon(size, paths.map(stroke), {}, colour, strokeWidth)

const appWindow = (
  backgroundColor: string,
  border: string,
  children: CardNode[],
  style: Style = {}
) =>
  column(
    {
      width: WIDTH,
      height: HEIGHT,
      backgroundColor,
      border: `2px solid ${border}`,
      borderRadius: 24,
      overflow: "hidden",
      ...style
    },
    children
  )

const sendButton = (
  size: number,
  backgroundColor: string,
  colour: string,
  borderRadius = size / 2
) =>
  el(
    {
      width: size,
      height: size,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor,
      borderRadius
    },
    [glyph(SEND, size * 0.56, colour, 2.5)]
  )

/** Claude Desktop: warm greys, serif replies, a two-row message box. */
export const claudeCard = (input: Header & { chat: Exchange }) => {
  const GREY = "#9c9a92"
  const { question, answer } = input.chat
  return card({ ...input, mark: claudeMark() }, [
    appWindow(
      "#262624",
      "#3d3d3a",
      [
        el(
          {
            alignSelf: "flex-end",
            padding: "13px 24px",
            backgroundColor: "#141413",
            borderRadius: 18,
            fontSize: 28,
            color: "#faf9f5"
          },
          question
        ),
        el({ alignItems: "center", marginTop: 14, fontSize: 23, color: GREY }, [
          "Used NTUMods",
          glyph(CHEVRON, 24, GREY)
        ]),
        el(
          {
            display: "block",
            lineClamp: 2,
            marginTop: 8,
            fontFamily: "Serif",
            fontWeight: 400,
            fontSize: 32,
            lineHeight: 1.3,
            color: "#faf9f5"
          },
          answer
        ),
        el({ flexGrow: 1 }),
        column(
          {
            height: 118,
            justifyContent: "space-between",
            padding: "16px 18px 14px 24px",
            backgroundColor: "#30302e",
            border: "2px solid #45443f",
            borderRadius: 24
          },
          [
            el({ fontSize: 25, color: GREY }, "Reply to Claude..."),
            el({ alignItems: "center", justifyContent: "space-between" }, [
              glyph(PLUS, 32, GREY),
              sendButton(42, "#c6613f", "#ffffff", 12)
            ])
          ]
        )
      ],
      { padding: "22px 32px 24px" }
    )
  ])
}

/** ChatGPT: neutral greys and a pill-shaped message box. */
export const chatgptCard = (input: Header & { chat: Exchange }) => {
  const GREY = "#afafaf"
  const { question, answer } = input.chat
  return card({ ...input, mark: openaiMark() }, [
    appWindow(
      "#212121",
      "#3a3a3a",
      [
        el(
          {
            alignSelf: "flex-end",
            padding: "14px 28px",
            backgroundColor: "#303030",
            borderRadius: 32,
            fontSize: 30
          },
          question
        ),
        el({ alignItems: "center", marginTop: 18, fontSize: 25, color: GREY }, [
          "Used NTUMods",
          glyph(CHEVRON, 26, GREY)
        ]),
        el(
          {
            display: "block",
            lineClamp: 2,
            marginTop: 10,
            fontSize: 31,
            lineHeight: 1.35
          },
          answer
        ),
        el({ flexGrow: 1 }),
        el(
          {
            height: 80,
            alignItems: "center",
            padding: "0 16px 0 24px",
            backgroundColor: "#303030",
            borderRadius: 40,
            fontSize: 28,
            color: GREY
          },
          [
            glyph(PLUS, 34, INK),
            el({ flexGrow: 1, marginLeft: 18 }, "Ask anything"),
            sendButton(52, "#ffffff", "#0d0d0d")
          ]
        )
      ],
      { padding: "24px 32px 24px" }
    )
  ])
}

/** Claude Code: the command, then a question in the terminal. */
export const terminalCard = (
  input: Header & { command: string; chat: Exchange; call: string }
) => {
  const GREY = "#8a8a8a"
  const SIZE = 23
  const line = (children: CardChild[], style: Style = {}) =>
    el(
      {
        ...MONO,
        alignItems: "center",
        height: 40,
        padding: "0 32px",
        fontSize: SIZE,
        ...style
      },
      children
    )
  const dot = (colour: string) => el({ width: 30, color: colour }, "●")
  return card({ ...input, mark: claudeMark() }, [
    appWindow(
      "#141414",
      "#333333",
      [
        line([el({ width: 30, color: GREEN }, "$"), input.command]),
        line([el({ width: 30, color: GREEN }, "$"), "claude"]),
        line([el({ width: 30, color: GREY }, "›"), input.chat.question], {
          height: 46,
          margin: "14px 0",
          backgroundColor: "#303030"
        }),
        line([
          dot(GREEN),
          "ntumods - ",
          input.chat.tool,
          el({ color: GREY }, ` (MCP)(${input.call})`)
        ]),
        line([dot(INK), input.chat.answer], { marginTop: 8 }),
        el({ flexGrow: 1 }),
        line(
          [
            el({ width: 30, color: GREY }, "›"),
            el({ width: 13, height: 28, backgroundColor: "#c8c8c8" })
          ],
          {
            height: 56,
            borderTop: "2px solid #4a4a4a",
            borderBottom: "2px solid #4a4a4a"
          }
        )
      ],
      { padding: "18px 0 22px" }
    )
  ])
}

const EDITOR = 556
const editor = (
  file: string,
  code: string,
  colours: { tabs: string; tab: string; border: string; accent: string }
) =>
  column({ width: EDITOR, borderRight: `2px solid ${colours.border}` }, [
    el({ height: 52, backgroundColor: colours.tabs }, [
      el(
        {
          alignItems: "center",
          height: 52,
          padding: "0 24px",
          backgroundColor: colours.tab,
          borderTop: `3px solid ${colours.accent}`,
          borderRight: `2px solid ${colours.border}`,
          fontSize: 21
        },
        [el({ ...MONO, marginRight: 12, color: YELLOW }, "{}"), file]
      )
    ]),
    el({ paddingTop: 18 }, [
      column(
        { width: 42, alignItems: "flex-end" },
        code
          .split("\n")
          .map((_, i) =>
            el(
              { ...MONO, height: 34, fontSize: 21, color: "#6e7681" },
              String(i + 1)
            )
          )
      ),
      column({ marginLeft: 16 }, codeLines(code, 21, "#9cdcfe"))
    ])
  ])

const pane = (children: CardNode[], style: Style = {}) =>
  column(
    { width: WIDTH - EDITOR - 4, height: HEIGHT - 4, padding: 22, ...style },
    children
  )

const paneAnswer = (text: string) =>
  el(
    {
      display: "block",
      lineClamp: 3,
      width: 460,
      marginTop: 12,
      fontSize: 25,
      lineHeight: 1.35
    },
    text
  )

/** Cursor: the config file beside the agent. */
export const cursorCard = (
  input: Header & { file: string; code: string; chat: Exchange }
) => {
  const GREY = "#8c8c8c"
  const BORDER = "#2e2e2e"
  const { question, tool, answer } = input.chat
  return card({ ...input, mark: cursorMark() }, [
    appWindow(
      "#181818",
      BORDER,
      [
        editor(input.file, input.code, {
          tabs: "#141414",
          tab: "#181818",
          border: BORDER,
          accent: "#181818"
        }),
        pane(
          [
            el(
              {
                padding: "13px 18px",
                backgroundColor: "#232323",
                border: "2px solid #383838",
                borderRadius: 12,
                fontSize: 24
              },
              question
            ),
            el({ marginTop: 20, fontSize: 21, color: GREY }, [
              "Ran",
              el({ marginLeft: 8 }, tool)
            ]),
            paneAnswer(answer),
            el({ flexGrow: 1 }),
            column(
              {
                height: 104,
                justifyContent: "space-between",
                padding: "13px 16px",
                backgroundColor: "#232323",
                border: "2px solid #383838",
                borderRadius: 14
              },
              [
                el({ fontSize: 22, color: GREY }, "Add a follow-up"),
                el({ alignItems: "center", justifyContent: "space-between" }, [
                  el(
                    {
                      padding: "3px 16px",
                      backgroundColor: "#343434",
                      borderRadius: 99,
                      fontSize: 19
                    },
                    "Agent"
                  ),
                  sendButton(34, "#e4e4e4", "#181818")
                ])
              ]
            )
          ],
          { backgroundColor: "#141414" }
        )
      ],
      { flexDirection: "row" }
    )
  ])
}

/** VS Code: the config file beside the Chat view. */
export const vscodeCard = (
  input: Header & { file: string; code: string; chat: Exchange }
) => {
  const GREY = "#9d9d9d"
  const BORDER = "#2b2b2b"
  const { question, tool, answer } = input.chat
  return card({ ...input, mark: vscodeMark() }, [
    appWindow(
      "#1f1f1f",
      BORDER,
      [
        editor(input.file, input.code, {
          tabs: "#181818",
          tab: "#1f1f1f",
          border: BORDER,
          accent: "#0078d4"
        }),
        pane(
          [
            el({ fontSize: 18, color: GREY }, "CHAT"),
            el(
              {
                alignSelf: "flex-end",
                marginTop: 14,
                padding: "10px 18px",
                backgroundColor: "#26477866",
                borderRadius: 10,
                fontSize: 24
              },
              question
            ),
            el(
              {
                alignItems: "center",
                marginTop: 18,
                fontSize: 21,
                color: GREY
              },
              [
                glyph(TICK, 22, GREY),
                el({ marginLeft: 10 }, `Ran ${tool} - ntumods`)
              ]
            ),
            paneAnswer(answer),
            el({ flexGrow: 1 }),
            column(
              {
                height: 96,
                justifyContent: "space-between",
                padding: "11px 14px",
                backgroundColor: "#313131",
                border: "2px solid #0078d4",
                borderRadius: 6
              },
              [
                el({ fontSize: 21, color: GREY }, "Describe what to build"),
                el(
                  {
                    alignItems: "center",
                    justifyContent: "space-between",
                    fontSize: 19
                  },
                  ["Agent", glyph(SEND, 26, INK)]
                )
              ]
            )
          ],
          { backgroundColor: "#181818" }
        )
      ],
      { flexDirection: "row" }
    )
  ])
}

/** Any other client: the values its "add a server" form asks for. */
export const formCard = (input: Header & { fields: [string, string][] }) =>
  card(input, [
    panel(
      { height: HEIGHT, padding: "10px 36px", justifyContent: "space-evenly" },
      input.fields.map(([label, value]) =>
        el({ alignItems: "center" }, [
          el({ width: 230, fontSize: 28, color: MUTED }, label),
          el(
            {
              flexGrow: 1,
              height: 68,
              alignItems: "center",
              padding: "0 24px",
              backgroundColor: PAPER,
              border: `2px solid ${LINE}`,
              borderRadius: 14,
              fontSize: 28
            },
            value
          )
        ])
      )
    )
  ])

/** The assistants on one side, NTUMods between them and its data. */
export const connectionsCard = (
  input: Header & { clients: [CardNode, string][]; data: string[] }
) => {
  const TILE = 194
  const HUB = 200
  const hubLeft = 520
  const middle = HEIGHT / 2
  const dataLeft = 812
  const dataTop = (i: number) => 28 + i * 94
  const wire = (d: string) =>
    el({}, undefined, "path", { d, stroke: BLUE, strokeWidth: 4, fill: "none" })
  return card(input, [
    el({ position: "relative", width: WIDTH, height: HEIGHT }, [
      el(
        { position: "absolute", left: 0, top: 0 },
        [
          wire(`M404 ${middle}H${hubLeft}`),
          ...input.data.map((_, i) => {
            const y = dataTop(i) + 34
            const from = hubLeft + HUB
            return wire(
              `M${from} ${middle}C${from + 50} ${middle} ${dataLeft - 50} ${y} ${dataLeft} ${y}`
            )
          })
        ],
        "svg",
        {
          width: WIDTH,
          height: HEIGHT,
          viewBox: `0 0 ${WIDTH} ${HEIGHT}`
        }
      ),
      ...input.clients.map(([logo, name], i) =>
        at((i % 2) * (TILE + GAP), Math.floor(i / 2) * (TILE + GAP), {}, [
          panel(
            {
              width: TILE,
              height: TILE,
              padding: 0,
              alignItems: "center",
              justifyContent: "center"
            },
            [logo, el({ marginTop: 18, fontSize: 26 }, name)]
          )
        ])
      ),
      at(hubLeft, middle - HUB / 2, {}, [
        column(
          {
            width: HUB,
            height: HUB,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: PAPER,
            border: `4px solid ${BLUE}`,
            borderRadius: 36
          },
          [
            el({ width: 108, height: 108 }, undefined, "img", {
              src: input.logo,
              width: 108,
              height: 108
            }),
            bold("NTUMods", { marginTop: 4, fontSize: 28 })
          ]
        )
      ]),
      ...input.data.map((name, i) =>
        at(
          dataLeft,
          dataTop(i),
          {
            width: WIDTH - dataLeft,
            height: 68,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: PANEL,
            borderRadius: 34,
            fontSize: 28
          },
          [name]
        )
      )
    ])
  ])
}

/** Questions to ask, each leading to the tool that answers it. */
export const questionsCard = (
  input: Header & { questions: [question: string, tool: string][] }
) =>
  card(input, [
    column(
      { height: HEIGHT, justifyContent: "space-between" },
      input.questions.map(([question, tool]) =>
        el({ alignItems: "center", height: 84 }, [
          bubble(question, {
            padding: "20px 32px",
            borderRadius: 42,
            fontSize: 32
          }),
          el({ flexGrow: 1, height: 3, backgroundColor: LINE }),
          el(
            {
              ...MONO,
              padding: "14px 24px",
              border: `3px solid ${LINE}`,
              borderRadius: 99,
              fontSize: 25,
              color: BLUE
            },
            tool
          )
        ])
      )
    )
  ])

/** Names as chips, the way tags are shown on the site. */
export const chipsCard = (
  input: Header & { chips: [name: string, count?: number][]; size?: number }
) => {
  const size = input.size ?? 32
  return card(
    input,
    [
      el(
        { flexWrap: "wrap", margin: "0 -14px -18px 0" },
        input.chips.map(([name, count]) =>
          el(
            {
              alignItems: "center",
              margin: "0 14px 18px 0",
              padding: `${size * 0.5}px ${size * 0.9}px`,
              backgroundColor: PANEL,
              border: `2px solid ${LINE}`,
              borderRadius: 99,
              // A name without a count is a tool's, so it is code.
              ...(count === undefined
                ? { ...MONO, fontSize: size * 0.88 }
                : { fontSize: size })
            },
            [
              name,
              ...(count === undefined
                ? []
                : [bold(String(count), { marginLeft: 16, color: BLUE })])
            ]
          )
        )
      )
    ],
    "center"
  )
}

/** Big numbers. The first can take a whole row. */
export const numbersCard = (
  input: Header & {
    hero?: { label: string; value: string }
    numbers: { value: string; label: string; colour?: string }[]
    columns: number
  }
) => {
  const { hero, numbers, columns } = input
  const rows = Math.ceil(numbers.length / columns)
  const heroHeight = hero ? 150 : 0
  const height = Math.floor(
    (HEIGHT - (hero ? heroHeight + GAP : 0) - GAP * (rows - 1)) / rows
  )
  const width = (WIDTH - GAP * (columns - 1)) / columns
  return card(input, [
    ...(hero
      ? [
          panel(
            {
              height: heroHeight,
              justifyContent: "center",
              marginBottom: GAP,
              backgroundColor: "hsl(217, 60%, 20%)"
            },
            [
              el({ fontSize: 26 }, hero.label),
              bold(hero.value, { fontSize: 56, letterSpacing: -1.5 })
            ]
          )
        ]
      : []),
    ...Array.from({ length: rows }, (_, row) =>
      el(
        { marginTop: row === 0 ? 0 : GAP },
        numbers.slice(row * columns, (row + 1) * columns).map((item, i) =>
          panel(
            {
              width,
              height,
              marginLeft: i === 0 ? 0 : GAP,
              justifyContent: "center"
            },
            [
              bold(item.value, {
                fontSize: 60,
                lineHeight: 1.15,
                letterSpacing: -1.5,
                color: item.colour ?? INK
              }),
              el({ display: "block", fontSize: 25, color: MUTED }, item.label)
            ]
          )
        )
      )
    )
  ])
}

/** HTTP status codes, coloured by what they mean. */
export const statusCard = (
  input: Header & { codes: [code: string, meaning: string][] }
) =>
  numbersCard({
    ...input,
    columns: 3,
    numbers: input.codes.map(([value, label]) => ({
      value,
      label,
      colour: { 2: GREEN, 4: YELLOW, 5: RED }[value[0]] ?? BLUE
    }))
  })

/** Four things with a line about each. */
export const tilesCard = (
  input: Header & {
    bar?: string
    tiles: { tag?: string; name: string; text: string }[]
  }
) => {
  const height = input.bar ? 152 : 194
  const tile = ({ tag, name, text }: (typeof input.tiles)[number]) =>
    panel({ width: 528, height, justifyContent: "center" }, [
      ...(tag ? [bold(tag, { fontSize: 22, color: BLUE })] : []),
      tag
        ? el({ ...MONO, marginTop: 4, fontSize: 28 }, name)
        : bold(name, { fontSize: 32 }),
      el(
        {
          display: "block",
          lineClamp: 2,
          marginTop: 6,
          fontSize: 25,
          lineHeight: 1.25,
          color: MUTED
        },
        text
      )
    ])
  return card(input, [
    ...(input.bar ? [inputBar([barText(input.bar)])] : []),
    ...[0, 2].map((from) =>
      el(
        { justifyContent: "space-between", marginTop: from === 0 ? 0 : GAP },
        input.tiles.slice(from, from + 2).map(tile)
      )
    )
  ])
}

/** Files under an address, joined by lines like a folder tree. */
export const treeCard = (
  input: Header & { root: string; files: [name: string, about: string][] }
) => {
  const ROW = 67
  const top = 66
  return card(input, [
    el(
      {
        position: "relative",
        width: WIDTH,
        height: top + ROW * input.files.length
      },
      [
        at(0, 4, { ...MONO, fontSize: 31 }, [input.root]),
        at(18, top - 6, {
          width: 3,
          height: ROW * (input.files.length - 1) + ROW / 2 + 7,
          backgroundColor: LINE
        }),
        ...input.files.flatMap(([name, about], i) => [
          at(18, top + i * ROW + ROW / 2, {
            width: 44,
            height: 3,
            backgroundColor: LINE
          }),
          at(80, top + i * ROW, { height: ROW, alignItems: "center" }, [
            icon(
              30,
              [
                stroke(
                  "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"
                ),
                stroke("M14 2v4a2 2 0 0 0 2 2h4")
              ],
              { marginRight: 16 }
            ),
            el({ ...MONO, width: 505, fontSize: 27, color: CODE }, name),
            el({ fontSize: 26, color: MUTED }, about)
          ])
        ])
      ]
    )
  ])
}

/** What to check, ticked. */
export const checklistCard = (input: Header & { checks: string[] }) =>
  card(
    input,
    input.checks.map((check, i) =>
      panel(
        {
          flexDirection: "row",
          alignItems: "center",
          height:
            (HEIGHT - GAP * (input.checks.length - 1)) / input.checks.length,
          marginTop: i === 0 ? 0 : GAP
        },
        [
          el(
            {
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              marginRight: 22,
              backgroundColor: GREEN,
              borderRadius: 22
            },
            [glyph(TICK, 28, PAPER, 3)]
          ),
          el({ fontSize: 32 }, check)
        ]
      )
    )
  )

/** A change on its own branch, from main and back into it. */
export const branchCard = (input: Header & { steps: string[] }) => {
  const MAIN = 300
  const BRANCH = 110
  const xs = [250, 536, 822]
  const node = (x: number, y: number, colour: string) =>
    at(x - 17, y - 17, {
      width: 34,
      height: 34,
      backgroundColor: PAPER,
      border: `7px solid ${colour}`,
      borderRadius: 17
    })
  const label = (x: number, y: number, text: string, style: Style = {}) =>
    at(
      x - 150,
      y,
      { width: 300, justifyContent: "center", fontSize: 30, ...style },
      [text]
    )
  const path = (d: string, colour: string) =>
    el({}, undefined, "path", {
      d,
      stroke: colour,
      strokeWidth: 7,
      fill: "none"
    })
  return card(input, [
    el({ position: "relative", width: WIDTH, height: 400 }, [
      el(
        { position: "absolute", left: 0, top: 0 },
        [
          path(`M0 ${MAIN}H${WIDTH}`, LINE),
          path(
            `M70 ${MAIN}C150 ${MAIN} 130 ${BRANCH} 220 ${BRANCH}H850C940 ${BRANCH} 920 ${MAIN} 1000 ${MAIN}`,
            BLUE
          )
        ],
        "svg",
        { width: WIDTH, height: 400, viewBox: `0 0 ${WIDTH} 400` }
      ),
      ...xs.map((x) => node(x, BRANCH, BLUE)),
      node(70, MAIN, MUTED),
      node(1000, MAIN, GREEN),
      ...input.steps.slice(0, 3).map((s, i) => label(xs[i], BRANCH - 74, s)),
      at(0, MAIN + 34, { fontSize: 30, color: MUTED }, ["NTUMods"]),
      at(
        WIDTH - 420,
        MAIN + 34,
        {
          width: 420,
          justifyContent: "flex-end",
          fontSize: 30,
          color: GREEN
        },
        [input.steps[3]]
      )
    ])
  ])
}

/** How one module's records join: module to index to classes, and its exam. */
export const recordsCard = (
  input: Header & {
    module: [code: string, title: string]
    index: string
    slots: { type: string; text: string }[]
    exam: string
  }
) => {
  const box = (
    left: number,
    top: number,
    width: number,
    height: number,
    label: string,
    children: CardNode[]
  ) =>
    at(left, top, {}, [
      panel({ width, height, padding: "20px 24px" }, [
        el({ fontSize: 22, color: MUTED }, label),
        ...children
      ])
    ])
  const line = (left: number, top: number, width: number, height: number) =>
    at(left, top, { width, height, backgroundColor: BLUE })
  return card(input, [
    el({ position: "relative", width: WIDTH, height: HEIGHT }, [
      line(320, 119, 70, 3),
      line(610, 119, 70, 3),
      line(150, 240, 3, 95),
      line(150, 332, 240, 3),
      box(0, 0, 320, 240, "Module", [
        bold(input.module[0], { marginTop: 6, fontSize: 44 }),
        el(
          { display: "block", marginTop: 4, fontSize: 26, lineHeight: 1.25 },
          input.module[1]
        )
      ]),
      box(390, 51, 220, 138, "Class index", [
        bold(input.index, { marginTop: 6, fontSize: 44 })
      ]),
      box(
        680,
        0,
        392,
        240,
        "Classes",
        input.slots.slice(0, 3).map(({ type, text }) => {
          const [backgroundColor, color] = TYPE_COLOURS[type] ?? [LINE, INK]
          return el({ alignItems: "center", marginTop: 12 }, [
            el(
              {
                width: 66,
                justifyContent: "center",
                marginRight: 14,
                padding: "3px 0",
                backgroundColor,
                borderRadius: 99,
                fontSize: 21,
                color
              },
              type
            ),
            el({ fontSize: 24 }, text)
          ])
        })
      ),
      box(390, 264, 682, 140, "Exam", [
        bold(input.exam, { marginTop: 6, fontSize: 34 })
      ])
    ])
  ])
}

/** A response beside what it means for one class index. */
export const vacancyCard = (
  input: Header & {
    bar: string
    code: string
    index: string
    vacancies: number
    waitlist: number
  }
) =>
  card(input, [
    inputBar(tagged("GET", input.bar)),
    el({ justifyContent: "space-between" }, [
      codePanel(input.code, {
        width: 528,
        height: 318,
        justifyContent: "center"
      }),
      panel({ width: 528, height: 318, justifyContent: "center" }, [
        el({ fontSize: 28, color: MUTED }, `Example: index ${input.index}`),
        el({ marginTop: 16 }, [
          column({ width: 236 }, [
            bold(String(input.vacancies), {
              fontSize: 96,
              lineHeight: 1.1,
              color: GREEN
            }),
            el({ fontSize: 28 }, "vacancies")
          ]),
          column({}, [
            bold(String(input.waitlist), { fontSize: 96, lineHeight: 1.1 }),
            el({ fontSize: 28 }, "on the waitlist")
          ])
        ])
      ])
    ])
  ])

const browser = (address: string, content: CardNode[]) =>
  column(
    {
      width: WIDTH,
      height: HEIGHT,
      border: `2px solid ${LINE}`,
      borderRadius: 24,
      overflow: "hidden"
    },
    [
      el(
        {
          height: 60,
          alignItems: "center",
          padding: "0 24px",
          backgroundColor: PANEL
        },
        [
          ...[RED, YELLOW, GREEN].map((backgroundColor) =>
            el({
              width: 16,
              height: 16,
              marginRight: 10,
              backgroundColor,
              borderRadius: 8
            })
          ),
          el(
            {
              flexGrow: 1,
              marginLeft: 16,
              padding: "6px 22px",
              backgroundColor: PAPER,
              borderRadius: 99,
              fontSize: 23,
              color: MUTED
            },
            address
          )
        ]
      ),
      el({ flexGrow: 1 }, content)
    ]
  )

/** A planned week without times. */
const weekGrid = (input: {
  blocks: TimetableBlock[]
  hours: { from: number; to: number }
  width: number
  height: number
}) => {
  const { hours, width, height } = input
  const DAY = width / 5
  const HOUR = (height - 42) / (hours.to - hours.from)
  return el({ position: "relative", width, height }, [
    ...DAYS.slice(1, 6).map((day, i) =>
      at(
        i * DAY,
        0,
        {
          width: DAY,
          height,
          justifyContent: "center",
          paddingTop: 5,
          borderRight: `2px solid ${LINE}`,
          fontSize: 18,
          color: MUTED
        },
        [day]
      )
    ),
    ...input.blocks.map((b) => {
      const [backgroundColor, color] = TYPE_COLOURS[b.type] ?? [LINE, INK]
      const top = ((b.start - hours.from * 60) / 60) * HOUR
      return at(
        (b.day - 1) * DAY + 5,
        Math.round(34 + top),
        {
          width: DAY - 12,
          height: Math.round(((b.end - b.start) / 60) * HOUR) - 3,
          paddingLeft: 10,
          paddingTop: 5,
          backgroundColor,
          borderRadius: 7,
          fontSize: 17,
          fontWeight: 700,
          color
        },
        [b.code]
      )
    })
  ])
}

/** The planner in a browser, with an assistant working beside it. */
export const browserCard = (
  input: Header & {
    address: string
    blocks: TimetableBlock[]
    hours: { from: number; to: number }
    chat: Exchange
  }
) => {
  const DAY = 122
  const { question, tool, answer } = input.chat
  return card(input, [
    browser(input.address, [
      weekGrid({ ...input, width: DAY * 5, height: 340 }),
      column(
        {
          width: WIDTH - 5 * DAY - 4,
          height: 340,
          padding: 20,
          backgroundColor: PANEL
        },
        [
          bubble(question, {
            alignSelf: "flex-end",
            maxWidth: 400,
            padding: "12px 22px",
            backgroundColor: LINE,
            borderRadius: 24,
            fontSize: 25,
            lineHeight: 1.25
          }),
          el(
            {
              alignItems: "center",
              marginTop: 20,
              fontSize: 21,
              color: MUTED
            },
            [glyph(TICK, 22, GREEN), el({ marginLeft: 10 }, `Used ${tool}`)]
          ),
          el({ display: "block", marginTop: 8, fontSize: 26 }, answer),
          el({ flexGrow: 1 }),
          el(
            {
              height: 60,
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 10px 0 22px",
              backgroundColor: PAPER,
              border: `2px solid ${LINE}`,
              borderRadius: 30,
              fontSize: 23,
              color: MUTED
            },
            ["Ask about your plan", sendButton(40, BLUE, PAPER)]
          )
        ]
      )
    ])
  ])
}

/** The Chrome flag to turn on, then what to do next. */
export const flagCard = (
  input: Header & { address: string; flag: string; next: string }
) =>
  card(input, [
    browser(input.address, [
      column({ flexGrow: 1, justifyContent: "center", padding: "0 48px" }, [
        el({ justifyContent: "space-between", alignItems: "center" }, [
          bold(input.flag, { fontSize: 42 }),
          el(
            {
              padding: "12px 30px",
              backgroundColor: BLUE,
              borderRadius: 14,
              fontSize: 32,
              fontWeight: 700,
              color: PAPER
            },
            "Enabled"
          )
        ]),
        el({ height: 2, margin: "36px 0", backgroundColor: LINE }),
        el({ ...ONE_LINE, fontSize: 32, color: MUTED }, input.next)
      ])
    ])
  ])

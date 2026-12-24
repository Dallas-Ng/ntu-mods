/**
 * The social cards of /tools and each tool, by path. Every number is worked out
 * as the tool itself does it, from NTU's latest programme AU figures or the
 * tool's own sample grades.
 */

import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"

import COHORTS from "@/data/api/programme-au/cohorts.json"
import { siteConfig } from "@/config/site"
import {
  AU_SEGMENTS,
  fmtAu,
  iccDetail,
  minorFitLabel,
  type AuSegmentKey
} from "@/components/programme-au/au-shared"
import { TOOL_ICONS } from "@/components/tools/tool-icons"
import {
  planBands,
  SAMPLE_GRADES,
  STATUS_TEXT,
  type BandStatus
} from "@/lib/cgpa"
import { cgpa, optimise, parseTranscriptLines } from "@/lib/fgo"
import { SAMPLE_LINES } from "@/lib/fgo-sample"
import {
  BLUE,
  el,
  GREEN,
  INK,
  LINE,
  MUTED,
  ONE_LINE,
  PANEL,
  PAPER,
  type CardNode
} from "@/lib/og/cards"
import {
  auPerSemester,
  computeBucketTargets,
  DEFAULT_COMPARE_IDS,
  resolveAu,
  type ProgrammeAuCohortFile,
  type ProgrammeAuEntry
} from "@/lib/programme-au-buckets"
import { CATEGORY_SHORT_LABELS } from "@/lib/programme-au-categories"

import {
  at,
  bold,
  card,
  column,
  GAP,
  HEIGHT,
  MONO,
  panel,
  WIDTH,
  YELLOW,
  RED
} from "./docs-designs"

const muted = (text: string, fontSize: number) =>
  el({ fontSize, color: MUTED }, text)
const row = (children: CardNode[], style = {}) =>
  el(
    { justifyContent: "space-between", alignItems: "center", ...style },
    children
  )
const fixed = (value: number) => value.toFixed(2)
const toolName = (href: string) =>
  siteConfig.tools.find((tool) => tool.href === href)!.name

const SEGMENT_COLOURS: Record<AuSegmentKey, string> = {
  core: BLUE,
  majorPe: MUTED,
  icc: GREEN,
  bde: YELLOW,
  scholar: RED
}
const STATUS_COLOURS: Record<BandStatus, string> = {
  secured: GREEN,
  possible: BLUE,
  "out of reach": MUTED
}

const newest = COHORTS.map((meta) => meta.cohort)
  .sort()
  .at(-1)
const cohort = JSON.parse(
  readFileSync(
    new URL(`../../src/data/api/programme-au/${newest}.json`, import.meta.url),
    "utf8"
  )
) as ProgrammeAuCohortFile
/** The programmes Compare Programmes opens with, in the newest cohort. */
const programmes = (() => {
  const known = DEFAULT_COMPARE_IDS.flatMap(
    (id) => cohort.programmes.find((entry) => entry.id === id) ?? []
  )
  return known.length > 0 ? known : cohort.programmes.slice(0, 3)
})()
const [programme] = programmes
const targets = computeBucketTargets(programme)
const intake = `${cohort.label} intake`

/** Each category the programme has, with its AU. */
const segments = AU_SEGMENTS.map((segment) => ({
  ...segment,
  au: targets[segment.key]
})).filter(({ au }) => au > 0)

/** AU done after two years of the programme's own year-by-year plan. */
const progress = (() => {
  const years = programme.years.filter(({ year }) => year <= 2)
  const done = (...keys: (keyof ProgrammeAuEntry["totals"])[]) =>
    years.reduce(
      (sum, year) =>
        sum + keys.reduce((total, key) => total + resolveAu(year[key]), 0),
      0
    )
  return [
    { label: "Core", done: done("core"), target: targets.core },
    { label: "Major PE", done: done("majorPe"), target: targets.majorPe },
    {
      label: "ICC",
      done: done("iccCommonCore", "iccProfessional", "iccCareServeLearn"),
      target: targets.icc
    },
    { label: "BDE", done: done("bde"), target: targets.bde }
  ].filter(({ target }) => target > 0)
})()

// Lowest class first, as the planner shows them.
const bands = planBands(
  SAMPLE_GRADES.cgpa,
  SAMPLE_GRADES.doneAu,
  SAMPLE_GRADES.leftAu
).reverse()

const fgo = (() => {
  const { mods } = parseTranscriptLines(SAMPLE_LINES)
  const picked = optimise(mods, { quota: 24, bde: new Set() })
  return {
    mods,
    picks: mods.filter((m) => picked.has(m.id)),
    current: cgpa(mods),
    projected: cgpa(mods, picked)
  }
})()

const bar = (
  parts: { au: number; colour: string }[],
  total: number,
  width: number,
  height: number,
  track = PAPER
) =>
  el(
    {
      width,
      height,
      backgroundColor: track,
      borderRadius: height / 2,
      overflow: "hidden"
    },
    parts.map(({ au, colour }) =>
      el({
        width: Math.min(width, (au / total) * width),
        height,
        backgroundColor: colour,
        borderRadius: parts.length === 1 ? height / 2 : 0
      })
    )
  )
const segmentBar = (width: number, height: number) =>
  bar(
    segments.map(({ key, au }) => ({ au, colour: SEGMENT_COLOURS[key] })),
    Math.max(
      targets.total,
      segments.reduce((sum, { au }) => sum + au, 0)
    ),
    width,
    height
  )
const dot = (size: number, colour: string) =>
  el({
    width: size,
    height: size,
    marginRight: size * 0.55,
    backgroundColor: colour,
    borderRadius: size / 2
  })

const auRequirements = (logo: string) => {
  const boxes = [
    {
      label: "Major",
      au: targets.core + targets.majorPe,
      detail: `Core ${fmtAu(targets.core)}, Major PE ${fmtAu(targets.majorPe)}`
    },
    { label: "ICC", au: targets.icc, detail: iccDetail(programme.totals) },
    { label: "BDE", au: targets.bde, detail: minorFitLabel(targets.bde) }
  ]
  const perSemester = auPerSemester(targets.total, programme.durationYears)
  return card(
    {
      title: toolName("/tools/au-requirements").replace("Programme ", ""),
      facts: ["For every programme", intake],
      logo
    },
    [
      panel({ height: HEIGHT, padding: 28, justifyContent: "space-between" }, [
        row([
          column({ width: 780 }, [
            bold(programme.name, { ...ONE_LINE, fontSize: 28 }),
            muted(
              `${CATEGORY_SHORT_LABELS[programme.category]}, ${programme.durationYears} years, ~${perSemester} AU/sem`,
              22
            )
          ]),
          column({ alignItems: "flex-end" }, [
            bold(fmtAu(targets.total), { fontSize: 50, lineHeight: 1 }),
            muted("AU total", 20)
          ])
        ]),
        column({}, [
          segmentBar(WIDTH - 56, 18),
          el(
            { marginTop: 14, fontSize: 22 },
            segments.map(({ key, label, au }) =>
              el({ alignItems: "center", marginRight: 28 }, [
                dot(18, SEGMENT_COLOURS[key]),
                el({ marginRight: 7, color: MUTED }, label),
                fmtAu(au)
              ])
            )
          )
        ]),
        row(
          boxes.map(({ label, au, detail }) =>
            column(
              {
                width: 328,
                height: 146,
                padding: "18px 16px",
                backgroundColor: PAPER,
                borderRadius: 16
              },
              [
                muted(label, 21),
                el({ alignItems: "baseline", margin: "4px 0" }, [
                  bold(fmtAu(au), { marginRight: 8, fontSize: 36 }),
                  muted("AU", 21)
                ]),
                muted(detail, 19)
              ]
            )
          )
        )
      ])
    ]
  )
}

const compareProgrammes = (logo: string) => {
  const LABEL = 232
  const COLUMN = (WIDTH - 4 - LABEL) / programmes.length
  const totals = programmes.map((entry) => computeBucketTargets(entry))
  const rows = [
    ["Total AUs", "total"],
    ...AU_SEGMENTS.filter(({ key }) => key !== "scholar").map(
      ({ key, label }) => [label, key]
    )
  ] as [string, keyof (typeof totals)[number]][]
  const cells = (first: CardNode, rest: CardNode[], style = {}) =>
    el(style, [
      el({ width: LABEL, padding: "0 24px", alignItems: "center" }, [first]),
      ...rest.map((node) =>
        el(
          {
            width: COLUMN,
            padding: "0 24px",
            alignItems: "center",
            borderLeft: `2px solid ${LINE}`
          },
          [node]
        )
      )
    ])
  return card(
    {
      title: toolName("/tools/compare-programmes"),
      facts: ["Up to three side by side", intake],
      logo
    },
    [
      column(
        {
          width: WIDTH,
          height: HEIGHT,
          border: `2px solid ${LINE}`,
          borderRadius: 24,
          overflow: "hidden"
        },
        [
          cells(
            bold("Requirement", { fontSize: 22 }),
            programmes.map((entry) =>
              column({}, [
                bold(entry.name, {
                  display: "block",
                  lineClamp: 2,
                  width: COLUMN - 50,
                  fontSize: 22,
                  lineHeight: 1.3
                }),
                muted(CATEGORY_SHORT_LABELS[entry.category], 19)
              ])
            ),
            { height: 115, backgroundColor: PANEL }
          ),
          ...rows.map(([label, key]) =>
            cells(
              el({ fontSize: 23 }, label),
              totals.map((t) => el({ fontSize: 23 }, fmtAu(t[key]))),
              { height: 57, borderTop: `2px solid ${LINE}` }
            )
          )
        ]
      )
    ]
  )
}

const degreeAudit = (logo: string) =>
  card(
    {
      title: toolName("/tools/degree-audit"),
      facts: ["AUs done and left in each category"],
      logo
    },
    [
      panel({ height: HEIGHT, padding: 28, justifyContent: "space-between" }, [
        column({}, [
          bold(programme.name, { ...ONE_LINE, fontSize: 28 }),
          muted(`${fmtAu(targets.total)} AU required, ${intake}`, 22)
        ]),
        ...progress.map(({ label, done, target }) =>
          column({}, [
            row([
              el({ fontSize: 24 }, label),
              muted(`${fmtAu(done)} / ${fmtAu(target)} AU`, 22)
            ]),
            el({ marginTop: 8 }, [
              bar([{ au: done, colour: BLUE }], target, WIDTH - 56, 13)
            ])
          ])
        )
      ])
    ]
  )

const cgpaPlanner = (logo: string) => {
  const TAB = WIDTH / bands.length
  const HEAD = 154
  // The planner opens on the highest class still within reach.
  const active =
    bands.findLast((b) => b.status === "possible") ?? bands[bands.length - 1]
  const picked = bands.indexOf(active)
  // The corner that blends the open tab into the panel below.
  const curve = (left: number, d: string) =>
    at(left, HEAD - 24, {}, [
      el({}, el({}, undefined, "path", { d, fill: PANEL }), "svg", {
        width: 24,
        height: 24,
        viewBox: "0 0 24 24"
      })
    ])
  return card(
    {
      title: toolName("/tools/cgpa-planner"),
      facts: ["The grades you need for each honours class"],
      logo
    },
    [
      el({ position: "relative", width: WIDTH, height: HEIGHT }, [
        at(picked * TAB, 0, {
          width: TAB,
          height: HEAD + 24,
          backgroundColor: PANEL,
          borderRadius: 24
        }),
        ...(picked > 0
          ? [curve(picked * TAB - 24, "M24 0V24H0A24 24 0 0 0 24 0Z")]
          : []),
        ...(picked < bands.length - 1
          ? [curve((picked + 1) * TAB, "M0 0V24H24A24 24 0 0 1 0 0Z")]
          : []),
        ...bands.map((b, i) =>
          at(
            i * TAB,
            0,
            {
              flexDirection: "column",
              width: TAB,
              padding: "16px 0 0 24px",
              color: b === active ? INK : MUTED
            },
            [
              el({ fontSize: 23 }, b.label),
              el({ marginTop: 8, fontSize: 20 }, `CGPA ${fixed(b.min)}+`),
              el({ marginTop: 16, alignItems: "center", fontSize: 20 }, [
                dot(11, STATUS_COLOURS[b.status]),
                STATUS_TEXT[b.status]
              ])
            ]
          )
        ),
        at(0, HEAD, {}, [
          panel(
            {
              width: WIDTH,
              height: HEIGHT - HEAD,
              justifyContent: "center",
              ...(picked === 0 ? { borderTopLeftRadius: 0 } : {}),
              ...(picked === bands.length - 1
                ? { borderTopRightRadius: 0 }
                : {})
            },
            [
              muted(`For ${active.label}, CGPA ${fixed(active.min)}+`, 24),
              bold(
                active.grade
                  ? `Average ${active.grade} or better`
                  : STATUS_TEXT[active.status],
                { margin: "12px 0", fontSize: 58, letterSpacing: -2 }
              ),
              muted(
                `That is ${fixed(active.required)} grade points or more across your remaining ${SAMPLE_GRADES.leftAu} AU.`,
                24
              )
            ]
          )
        ])
      ])
    ]
  )
}

const fgoOptimiser = (logo: string) => {
  const picks = fgo.picks.slice(0, 3)
  return card(
    {
      title: toolName("/tools/fgo-optimiser"),
      facts: ["The modules to FGO for the highest CGPA"],
      logo
    },
    [
      panel({ height: 160, justifyContent: "center" }, [
        muted("Projected CGPA", 22),
        el({ alignItems: "baseline" }, [
          bold(fixed(fgo.projected), { fontSize: 60, lineHeight: 1.15 }),
          el(
            { marginLeft: 14, fontSize: 26, color: GREEN },
            `+${fixed(fgo.projected - fgo.current)}`
          )
        ]),
        muted(`Current ${fixed(fgo.current)}`, 22)
      ]),
      panel(
        { height: HEIGHT - 160 - GAP, marginTop: GAP, padding: "14px 28px" },
        [
          muted("Declare in the FGO portal", 22),
          ...picks.map((m, i) =>
            row(
              [
                el({ alignItems: "center" }, [
                  el(
                    { ...MONO, width: 116, fontSize: 24, color: MUTED },
                    m.code
                  ),
                  el({ ...ONE_LINE, width: 780, fontSize: 26 }, m.name)
                ]),
                bold(m.grade, { fontSize: 26 })
              ],
              {
                height: 56,
                marginTop: i === 0 ? 6 : 0,
                borderTop: `2px solid ${LINE}`
              }
            )
          )
        ]
      )
    ]
  )
}

/** Four tools, each with a small picture of what it works out. */
const index = (logo: string) => {
  const WIDE = 320
  const line = (label: string, value: string, below: CardNode) =>
    column({ width: WIDE }, [
      row([el({ fontSize: 16 }, label), muted(value, 15)], { height: 19 }),
      el({ marginTop: 4 }, [below])
    ])
  const pictures: [href: string, rows: CardNode[]][] = [
    [
      "/tools/fgo-optimiser",
      [
        ...fgo.picks.slice(0, 2).map((m) =>
          row(
            [
              el({ alignItems: "center" }, [
                el({ ...MONO, marginRight: 12, fontSize: 17 }, m.code),
                muted(m.grade, 17)
              ]),
              bold("P", { fontSize: 17, color: BLUE })
            ],
            {
              width: WIDE,
              height: 32,
              padding: "0 12px",
              backgroundColor: PANEL,
              borderRadius: 9
            }
          )
        ),
        row(
          [
            muted("Projected CGPA", 17),
            bold(fixed(fgo.projected), { fontSize: 17, color: GREEN })
          ],
          { width: WIDE, padding: "0 12px" }
        )
      ]
    ],
    [
      "/tools/cgpa-planner",
      bands
        .slice(1)
        .reverse()
        .map((b) =>
          line(
            b.label,
            STATUS_TEXT[b.status],
            // How far a CGPA of 5.00 for the rest would go towards the class.
            bar(
              [
                {
                  au: Math.max(0, 5 - Math.max(0, b.required - 1)),
                  colour: STATUS_COLOURS[b.status]
                }
              ],
              5,
              WIDE,
              7,
              PANEL
            )
          )
        )
    ],
    [
      "/tools/degree-audit",
      progress
        .filter(({ label }) => label !== "Major PE")
        .map(({ label, done, target }) =>
          line(
            label,
            `${fmtAu(done)} / ${fmtAu(target)} AU`,
            bar([{ au: done, colour: BLUE }], target, WIDE, 7, PANEL)
          )
        )
    ],
    [
      "/tools/au-requirements",
      [
        segmentBar(WIDE, 12),
        ...[0, 2].map((from) =>
          row(
            segments.slice(from, from + 2).map(({ key, label, au }) =>
              row(
                [
                  el({ alignItems: "center", fontSize: 16 }, [
                    dot(10, SEGMENT_COLOURS[key]),
                    label
                  ]),
                  muted(fmtAu(au), 16)
                ],
                {
                  width: 156,
                  height: 30,
                  padding: "0 10px",
                  backgroundColor: PANEL,
                  borderRadius: 9
                }
              )
            ),
            { width: WIDE }
          )
        )
      ]
    ]
  ]
  const tile = ([href, rows]: (typeof pictures)[number]) =>
    panel({ width: 528, height: 194, padding: 16 }, [
      column(
        {
          height: 122,
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 0",
          backgroundColor: PAPER,
          borderRadius: 14
        },
        rows
      ),
      el({ alignItems: "center", marginTop: 10 }, [
        el({ width: 22, height: 22, marginRight: 10 }, undefined, "img", {
          src: `data:image/svg+xml;base64,${Buffer.from(
            renderToStaticMarkup(
              createElement(TOOL_ICONS[href], { size: 22, color: "#94a3b8" })
            )
          ).toString("base64")}`,
          width: 22,
          height: 22
        }),
        bold(toolName(href), { fontSize: 22 })
      ])
    ])
  return card({ title: "Student tools", facts: ["Free", "No login"], logo }, [
    row(pictures.slice(0, 2).map(tile)),
    row(pictures.slice(2).map(tile), { marginTop: GAP })
  ])
}

export const TOOL_CARDS: Record<string, (logo: string) => CardNode> = {
  "/tools": index,
  "/tools/fgo-optimiser": fgoOptimiser,
  "/tools/cgpa-planner": cgpaPlanner,
  "/tools/degree-audit": degreeAudit,
  "/tools/au-requirements": auRequirements,
  "/tools/compare-programmes": compareProgrammes
}

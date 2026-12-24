/**
 * Draws the social cards that come from data: /mods, /exams, /timetable,
 * /links, /tools, /developers, /share, /faq, /ai-instructions, one per BDE and
 * topic page, /articles, one per article, /calendar, and one per module.
 *
 * - `pnpm og` draws all of them into out/og
 * - `--only SC1005,mods` draws just these
 * - `--pages` leaves out /calendar and the modules
 * - `--out dir` writes somewhere else
 *
 * The build runs it with `--pages --fallback` (scripts/build-post.mjs). The
 * others are drawn on request by the routes in src/astro/pages/og, so here they
 * are only for checking.
 *
 * - `--fallback` keeps going when a card fails: a card that cannot be drawn
 *   becomes the site's own image, with a warning. The build uses it, so odd
 *   data never blocks a deploy
 *
 * Every card is also checked: nothing may leave the image or enter the bottom
 * margin. Without `--fallback`, a card that does fails the run.
 */

import { fork } from "node:child_process"
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { availableParallelism } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { LANDING_PAGES, LANDING_SEMESTER_LABEL } from "@/config/landing-pages"
import { siteConfig } from "@/config/site"
import { LINK_CATEGORIES } from "@/config/student-links"
import { faqItem } from "@/components/faq/faq-content"
import {
  AI_INSTRUCTIONS_ONE_LINE,
  AI_INSTRUCTIONS_SUMMARY,
  AI_INSTRUCTIONS_TITLE
} from "@/lib/ai-instructions"
import { getAllAcademicYearCalendars } from "@/lib/academic-calendar"
import { formatCount } from "@/lib/format"
import { calendarCardData } from "@/lib/og/calendar"
import {
  calendarCard,
  CARD_HEIGHT,
  CARD_MARGIN,
  CARD_WIDTH,
  examsCard,
  linksCard,
  listCard,
  moduleCard,
  searchCard,
  spreadRows,
  tilesCard,
  timetableCard,
  type CardNode
} from "@/lib/og/cards"
import {
  moduleCardData,
  offeringCardData,
  pageCardName
} from "@/lib/og/image-url"
import { cardFonts, initRenderer, renderCard } from "@/lib/og/render"
import { formatSemesterSlash } from "@/lib/semesters"
import {
  getAllModuleMetadata,
  getModuleExamData,
  getModuleIndexesData,
  getModuleMetadata,
  getSemesterExamsData,
  latestOfferings,
  semestersWithExams,
  semestersWithOfferings
} from "@/lib/server/db/json-source"
import {
  getLandingChildren,
  getLandingModules
} from "@/lib/server/landing-data"

import { articleCard, articlesCard, readArticles } from "./article-cards"
import { DEVELOPER_CARDS } from "./developer-cards"
import { docsFonts } from "./docs-designs"
import { examPeriod } from "./exam-period"
import { FAQ_CARD_IDS, faqCard, readersCard, shareCard } from "./page-designs"
import { TOOL_CARDS } from "./tool-cards"
import { sampleWeek, TIMETABLE_HOURS } from "./sample-timetable"

const ROOT = fileURLToPath(new URL("../..", import.meta.url))
const option = (name: string) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : undefined
const OUT = path.resolve(ROOT, option("--out") ?? "out/og")
const fallback = process.argv.includes("--fallback")
const pagesOnly = process.argv.includes("--pages")

const names = option("--only")
const only = names ? new Set(names.split(",")) : null
const shard = Number(process.env.OG_SHARD ?? -1)
const shards = Number(process.env.OG_SHARDS ?? 1)

const logo = `data:image/png;base64,${await readFile(path.join(ROOT, "public/logo.png"), "base64")}`
const font = (weight: number) =>
  readFile(path.join(ROOT, `public/og/fonts/inter-${weight}.ttf`))
const require = createRequire(import.meta.url)
const wasm = (name: string) => readFile(require.resolve(name))

// The newest semester with classes, which the portal can list before it has any.
const [current] = semestersWithOfferings()
const currentLabel = formatSemesterSlash(current.year, current.semester)

type Card = { name: string; draw: () => CardNode | Promise<CardNode> }

const moduleCards: Card[] = latestOfferings().map(
  ({ code, year, semester }) => ({
    name: `mods/${code}`,
    draw: () =>
      moduleCard({
        ...moduleCardData({
          moduleData: getModuleMetadata(code, year, semester)!,
          year,
          semester,
          isCurrentOffering:
            year === current.year && semester === current.semester,
          exam: getModuleExamData(code, year, semester),
          indexes: getModuleIndexesData(code, year, semester)
        }),
        logo
      })
  })
)

const landingCards: Card[] = LANDING_PAGES.map((page) => ({
  name: pageCardName(page.path),
  draw: async () => {
    // "Film and cinema modules for AY2026/27 Semester 2" -> "Film and cinema"
    const title =
      page.path === "/bde"
        ? "NTU BDEs"
        : page.title
            .replace(` for ${LANDING_SEMESTER_LABEL}`, "")
            .replace(/ modules$/, "")
    if (page.hub) {
      const children = await getLandingChildren(page.path)
      return tilesCard({
        title,
        facts: [LANDING_SEMESTER_LABEL, `${children.length} topics`],
        tiles: children
          .sort((a, b) => b.count - a.count)
          .slice(0, 4)
          .map(({ page: child, count }) => ({
            name: child.name.replace(/ modules$/, ""),
            summary: child.summary,
            count
          })),
        logo
      })
    }
    const { modules, count } = await getLandingModules(page)
    return listCard({
      title,
      facts: [LANDING_SEMESTER_LABEL, `${count} modules`],
      rows: spreadRows(modules).map((m) => ({
        code: m.code,
        title: m.title,
        au: m.au,
        faculty: m.faculty ?? ""
      })),
      logo
    })
  }
}))

const modsCard: Card = {
  name: "mods",
  draw: () => {
    const all = Object.values(
      getAllModuleMetadata(current.year, current.semester)
    )
    const matches = (query: string) =>
      all.filter((m) => m.code.startsWith(query))
    // Four results fill the card, whichever modules are running.
    const search =
      ["SC10", ...all.map((m) => m.code.slice(0, 4))].find(
        (query) => matches(query).length >= 4
      ) ?? ""
    return searchCard({
      title: "NTU modules",
      facts: [currentLabel, `${formatCount(all.length)} modules`],
      query: search,
      rows: matches(search)
        .sort((a, b) => a.code.localeCompare(b.code))
        .slice(0, 4)
        .map((m) => ({
          code: m.code,
          title: m.title,
          au: m.au,
          faculty: ""
        })),
      logo
    })
  }
}

const portals = LINK_CATEGORIES.filter((c) => c.type === "external")
const linksPageCard: Card = {
  name: "links",
  draw: () =>
    linksCard({
      title: "Student links",
      facts: [
        `${portals.flatMap((c) => c.links).length} NTU portals in one place`
      ],
      links: portals[0].links.slice(0, 6),
      logo
    })
}

const examsPageCard: Card = {
  name: "exams",
  draw: () => {
    // The newest exam timetable can be older than the newest classes.
    const { year, semester } = semestersWithExams()[0]
    const exams = Object.values(getSemesterExamsData(year, semester))
    return examsCard({
      title: "NTU exam schedule",
      facts: [formatSemesterSlash(year, semester), `${exams.length} exams`],
      weeks: examPeriod(exams.map((exam) => exam.date)),
      logo
    })
  }
}

const sharePageCard: Card = {
  name: "share",
  draw: () =>
    shareCard({
      title: "Shared timetable",
      facts: ["View it, then copy it to edit as your own"],
      blocks: sampleWeek().blocks,
      logo
    })
}

/** The whole sentences that fit in `max` characters, and at least one. */
const firstSentences = (text: string, max: number) => {
  const [first, ...rest] = text.split(/(?<=\.) /)
  let out = first
  for (const sentence of rest) {
    if (out.length + sentence.length + 1 > max) break
    out += ` ${sentence}`
  }
  return out
}

const faqPageCard: Card = {
  name: "faq",
  draw: () => {
    const [open, ...closed] = FAQ_CARD_IDS.map(faqItem)
    return faqCard({
      title: "NTUMods FAQ",
      facts: ["Vacancies, exports, privacy and more"],
      open: [open.question, firstSentences(open.answer, 165)],
      closed: closed.map(({ question }) => question),
      logo
    })
  }
}

const aiPageCard: Card = {
  name: "ai-instructions",
  draw: () =>
    readersCard({
      title: "AI instructions",
      facts: ["What AI assistants should know about NTUMods"],
      file: `${new URL(siteConfig.url).host}/ai-instructions.md`,
      text: [
        AI_INSTRUCTIONS_TITLE,
        "",
        AI_INSTRUCTIONS_SUMMARY,
        "",
        // Lines of up to 46 characters, the most the panel holds.
        AI_INSTRUCTIONS_ONE_LINE.replace(/(.{1,46})(?: |$)/g, "$1\n").trim()
      ].join("\n"),
      logo
    })
}

const timetablePageCard: Card = {
  name: "timetable",
  draw: () => {
    const { blocks, semester } = sampleWeek()
    const codes = new Set(blocks.map((b) => b.code))
    return timetableCard({
      title: "NTU timetable planner",
      facts:
        codes.size > 1
          ? [semester, `${codes.size} modules`, "No clashes"]
          : [semester],
      blocks,
      hours: TIMETABLE_HOURS,
      logo
    })
  }
}

const pathCards: Card[] = Object.entries({
  ...TOOL_CARDS,
  ...DEVELOPER_CARDS
}).map(([page, card]) => ({ name: pageCardName(page), draw: () => card(logo) }))

const articles = readArticles()
const articleCards: Card[] = [
  { name: "articles", draw: () => articlesCard(articles, logo) },
  ...articles.map((article) => ({
    name: pageCardName(`/articles/${article.slug}`),
    draw: () => articleCard(article, logo)
  }))
]

// The 23rd of every month of the published years, to check each window.
const calendars = getAllAcademicYearCalendars()
const calendarCards: Card[] = calendars.flatMap(({ academicYear }) =>
  Array.from({ length: 12 }, (_, i) => {
    const day = new Date(Date.UTC(academicYear, 7 + i, 23))
      .toISOString()
      .slice(0, 10)
    return {
      name: `calendar-${day}`,
      draw: () => calendarCard({ ...calendarCardData(calendars, day), logo })
    }
  })
)

// A few single semesters, old and new, to check their layout.
const offeringCards: Card[] = [
  ["SC1004", current.year, current.semester],
  ["SC1005", "2024", "1"],
  ["CC0001", "2023", "2"],
  ["MH1810", "2019", "1"]
].flatMap(([code, year, semester]) => {
  const moduleData = getModuleMetadata(code, year, semester)
  if (!moduleData) return []
  return {
    name: `offering-${code}-${year}-${semester}`,
    draw: () =>
      moduleCard({
        ...offeringCardData({
          moduleData,
          year,
          semester,
          exam: getModuleExamData(code, year, semester),
          indexes: getModuleIndexesData(code, year, semester)
        }),
        logo
      })
  }
})

const cards = [
  sharePageCard,
  faqPageCard,
  aiPageCard,
  modsCard,
  examsPageCard,
  timetablePageCard,
  linksPageCard,
  ...pathCards,
  ...landingCards,
  ...articleCards,
  ...(pagesOnly ? [] : [...calendarCards, ...offeringCards, ...moduleCards])
].filter(
  ({ name }) => !only || only.has(name) || only.has(name.replace("mods/", ""))
)

async function draw(mine: Card[]) {
  await initRenderer(
    await wasm("satori/layout.wasm"),
    await wasm("@resvg/resvg-wasm/index_bg.wasm")
  )
  const fonts = [
    ...cardFonts(await font(500), await font(700)),
    ...(await docsFonts())
  ]
  const problems: string[] = []
  for (const card of mine) {
    const file = path.join(OUT, `${card.name}.png`)
    try {
      const png = await renderCard(
        await card.draw(),
        fonts,
        ({ left, top, width, height }) => {
          if (width === CARD_WIDTH && height === CARD_HEIGHT) return
          if (
            left < CARD_MARGIN ||
            top < CARD_MARGIN ||
            left + width > CARD_WIDTH - CARD_MARGIN ||
            top + height > CARD_HEIGHT - CARD_MARGIN
          ) {
            problems.push(
              `${card.name}: box ${[left, top, width, height].map(Math.round).join(" ")}`
            )
          }
        }
      )
      await writeFile(file, png)
    } catch (error) {
      problems.push(`${card.name}: not drawn, ${error}`)
      if (fallback) await copyFile(path.join(ROOT, "public/og-image.png"), file)
    }
  }
  return problems
}

if (shard >= 0) {
  const problems = await draw(cards.filter((_, i) => i % shards === shard))
  process.send?.(problems)
  process.disconnect?.()
} else {
  await mkdir(pagesOnly ? OUT : path.join(OUT, "mods"), { recursive: true })
  const started = performance.now()
  // Leave cores free: this runs next to other work on a laptop.
  const count = Math.max(1, Math.min(6, availableParallelism() - 2))
  const problems =
    cards.length < 50
      ? await draw(cards)
      : (
          await Promise.all(
            Array.from(
              { length: count },
              (_, i) =>
                new Promise<string[]>((resolve, reject) => {
                  let result: string[] | null = null
                  const child = fork(
                    fileURLToPath(import.meta.url),
                    process.argv.slice(2),
                    {
                      env: {
                        ...process.env,
                        OG_SHARD: String(i),
                        OG_SHARDS: String(count)
                      }
                    }
                  )
                  child.on("message", (m) => (result = m as string[]))
                  child.on("exit", (code) =>
                    result
                      ? resolve(result)
                      : reject(new Error(`shard ${i} exited with ${code}`))
                  )
                })
            )
          )
        ).flat()
  console.log(
    `${cards.length} cards in ${((performance.now() - started) / 1000).toFixed(1)}s, ${problems.length} problems`
  )
  for (const problem of problems.slice(0, 20)) {
    // On GitHub this shows on the run's page, so a lost card gets noticed.
    const prefix = process.env.GITHUB_ACTIONS ? "::warning::" : "Warning: "
    console.error(`${fallback ? prefix : ""}${problem}`)
  }
  if (problems.length > 0 && !fallback) process.exitCode = 1
}

/**
 * What each developer page's social card shows, by path. Tool names, limits,
 * files, answers and sample records come from the code and data the pages use;
 * only the short wording is written here. tests/lib/og-developer-cards.test.ts
 * fails when a page has no card.
 */

import COHORTS from "@/data/api/programme-au/cohorts.json"
import { LANDING_SEMESTER_LABEL } from "@/config/landing-pages"
import { siteConfig } from "@/config/site"
import { EARLIEST_YEAR } from "@/lib/developers/docs-helpers"
import {
  claudeCodeCommand,
  cursorConfig,
  mcpToolNotes,
  mcpUrl,
  toolSummaries,
  vscodeConfig
} from "@/lib/developers/mcp-docs"
import {
  webmcpGroups,
  webmcpGroupsFor,
  webmcpToolCount
} from "@/lib/developers/webmcp-docs"
import { STATUS_CODES } from "@/lib/developers/status-codes"
import { PUBLIC_SURFACES } from "@/lib/developers/surfaces"
import { formatCount } from "@/lib/format"
import { formatUpdatedDate } from "@/lib/freshness"
import { getIndexType } from "@/lib/get-index-type"
import {
  MAX_BODY_KB,
  MCP_EXAMS_MAX_LIMIT,
  MCP_RATE_LIMIT_PER_MIN,
  MCP_SEARCH_MAX_LIMIT
} from "@/lib/mcp/limits"
import type { McpToolName } from "@/lib/mcp/tools"
import { auLabel, DAYS, type CardNode } from "@/lib/og/cards"
import { formatSemesterSlash } from "@/lib/semesters"
import { getLastDataUpdate } from "@/lib/server/data-updates"
import {
  getModuleExamData,
  getModuleIndexesData,
  getModuleMetadata,
  getModuleSemesters,
  getPrerequisiteGraph,
  getSemesterExamsData,
  semestersWithExams,
  semestersWithOfferings
} from "@/lib/server/db/json-source"
import { getSemesterCounts } from "@/lib/server/db/repo"
import { VACANCY_INTERVAL_MINUTES } from "@/lib/vacancy/schedule"

import {
  branchCard,
  browserCard,
  chatgptCard,
  claudeCard,
  claudeMark,
  checklistCard,
  chipsCard,
  codeCard,
  connectionsCard,
  cursorCard,
  cursorMark,
  exchangeCard,
  flagCard,
  formCard,
  numbersCard,
  openaiMark,
  questionsCard,
  recordsCard,
  statusCard,
  tilesCard,
  terminalCard,
  treeCard,
  vacancyCard,
  vscodeCard,
  vscodeMark,
  type Exchange,
  type Header
} from "./docs-designs"
import { sampleWeek, TIMETABLE_HOURS } from "./sample-timetable"

type Draw = (logo: string) => Promise<CardNode>

/** A design, then its content, waiting for the logo. */
const draw =
  <T extends Header>(design: (input: T) => CardNode) =>
  (content: () => Omit<T, "logo"> | Promise<Omit<T, "logo">>): Draw =>
  async (logo) =>
    design({ ...(await content()), logo } as T)

const host = new URL(siteConfig.url).host
const bare = (url: string) => url.replace("https://", "")

/**
 * A module as its newest offering with classes has it: a new semester can be
 * listed before its classes are. The samples use SC1004, as the docs do.
 */
function sample(code: string) {
  const { year, semester } = getModuleSemesters(code).find(
    (o) =>
      Object.keys(getModuleIndexesData(code, o.year, o.semester)).length > 0
  )!
  return {
    semester: formatSemesterSlash(year, semester),
    module: getModuleMetadata(code, year, semester)!,
    exam: getModuleExamData(code, year, semester),
    indexes: getModuleIndexesData(code, year, semester)
  }
}

const examText = () => {
  const { exam } = sample("SC1004")
  return exam
    ? `${exam.date}, ${exam.start_time} to ${exam.end_time}`
    : "No exam listed"
}

const counts = async () => {
  const [current] = semestersWithOfferings()
  const [exams] = semestersWithExams()
  return {
    ...(await getSemesterCounts(current.year, current.semester)),
    exams: Object.keys(getSemesterExamsData(exams.year, exams.semester)).length,
    indexesFile: `${current.year}_${current.semester}`,
    examsFile: `${exams.year}_${exams.semester}`
  }
}

/** The question each setup page ends on, answered from the data. */
const ANSWERS = {
  what: (): Exchange => {
    const { module: m, exam } = sample("SC1004")
    return {
      question: "What is SC1004?",
      tool: "get_module",
      answer: `SC1004 is ${m.title}, a ${auLabel(m.au)} module. ${exam ? `Its exam is on ${examText()}.` : "It has no exam listed."}`
    }
  },
  requiredBy: (): Exchange => {
    const codes = getPrerequisiteGraph().SC1004?.requiredBy ?? []
    const more = codes.length - 5
    return {
      question: "Which modules list SC1004 as a prerequisite?",
      tool: "get_module",
      answer:
        codes.length > 0
          ? `${codes.slice(0, 5).join(", ")}${more > 0 ? ` and ${more} more` : ""}.`
          : "No module lists it."
    }
  },
  exam: (question: string): Exchange => ({
    question,
    tool: "get_exam",
    answer: sample("SC1004").exam
      ? `The SC1004 exam is on ${examText()}.`
      : `SC1004 has no exam listed for ${sample("SC1004").semester}.`
  }),
  indexes: (): Exchange => {
    const { indexes, semester } = sample("SC1004")
    const keys = Object.keys(indexes)
    return {
      question: "What indexes does SC1004 have?",
      tool: "get_module_indexes",
      answer: `SC1004 has ${keys.length} in ${semester}: ${keys.slice(0, 5).join(", ")}.`
    }
  }
}

/** A browser tool's name, checked against the ones the site registers. */
const webmcpTool = (name: string) => {
  if (!webmcpGroups.some((g) => g.tools.some((tool) => tool.name === name))) {
    throw new Error(`No WebMCP tool ${name}`)
  }
  return name
}

const setupFacts = ["NTUMods MCP server", "No sign-in", "No key"]

export const DEVELOPER_CARDS: Record<string, Draw> = {
  "/developers": draw(codeCard)(() => {
    const { module: m } = sample("SC1005")
    return {
      title: "NTU course data API",
      facts: ["Free, no key", "Open data", "MCP server"],
      tag: "GET",
      bar: `${host}/api/modules/SC1005`,
      code: `{
  "code": "${m.code}",
  "title": "${m.title}",
  "au": ${Number(m.au)},
  "school": "${m.faculty}",
  ...
}`
    }
  }),
  "/developers/quickstart": draw(codeCard)(() => ({
    title: "API quickstart",
    facts: ["Your first request in a minute", "No sign-up"],
    tag: "$",
    bar: `curl ${siteConfig.url}/api/modules/SC1004`,
    code: `// or in JavaScript
const res = await fetch(
  "${siteConfig.url}/api/modules/SC1004"
)
const module = await res.json()
console.log(module.title, module.au)`
  })),

  "/developers/github": draw(tilesCard)(() => ({
    title: "NTUMods on GitHub",
    facts: ["Open source", "Contributions welcome"],
    bar: bare(siteConfig.links.repo),
    tiles: [
      { name: "Report a problem", text: "Say what you expected and saw" },
      { name: "Suggest an idea", text: "Open an issue to talk it through" },
      { name: "Fix a typo", text: "A good first change" },
      { name: "Write an article", text: "Share what you know" }
    ]
  })),
  "/developers/github/first-contribution": draw(branchCard)(() => ({
    title: "Your first contribution",
    facts: ["Fix a typo on GitHub", "All in your browser"],
    steps: ["Find a typo", "Edit the file", "Commit it", "Open a pull request"]
  })),

  "/developers/mcp": draw(connectionsCard)(() => ({
    title: "NTUMods MCP server",
    facts: ["Real NTU data in your AI assistant", "Free"],
    clients: [
      [claudeMark(76), "Claude"],
      [openaiMark(76), "ChatGPT"],
      [cursorMark(76), "Cursor"],
      [vscodeMark(76), "VS Code"]
    ],
    data: ["Modules", "Indexes", "Exams", "Vacancies"]
  })),
  "/developers/mcp/claude-desktop": draw(claudeCard)(() => ({
    title: "Claude Desktop setup",
    facts: setupFacts,
    chat: ANSWERS.what()
  })),
  "/developers/mcp/claude-code": draw(terminalCard)(() => ({
    title: "Claude Code setup",
    facts: setupFacts,
    command: claudeCodeCommand,
    chat: ANSWERS.requiredBy(),
    call: 'code: "SC1004"'
  })),
  "/developers/mcp/chatgpt-codex": draw(chatgptCard)(() => ({
    title: "ChatGPT & Codex setup",
    facts: setupFacts,
    chat: ANSWERS.exam("When is the SC1004 exam?")
  })),
  "/developers/mcp/cursor": draw(cursorCard)(() => ({
    title: "Cursor setup",
    facts: setupFacts,
    file: "mcp.json",
    code: cursorConfig,
    chat: ANSWERS.indexes()
  })),
  "/developers/mcp/vscode": draw(vscodeCard)(() => ({
    title: "VS Code setup",
    facts: setupFacts,
    file: "mcp.json",
    code: vscodeConfig,
    chat: ANSWERS.exam("Is there an exam for SC1004?")
  })),
  "/developers/mcp/others": draw(formCard)(() => ({
    title: "MCP client setup",
    facts: setupFacts,
    fields: [
      ["Name", "NTUMods"],
      ["Server URL", mcpUrl],
      ["Transport", "Streamable HTTP"],
      ["Authentication", "None"]
    ]
  })),
  "/developers/mcp/tools": draw(questionsCard)(() => ({
    title: "MCP tools",
    facts: ["What your assistant can look up"],
    questions: (
      ["get_module", "get_vacancies", "get_exam", "list_exams"] as const
    ).map((name: McpToolName) => [mcpToolNotes[name].ask, name])
  })),
  "/developers/mcp/tools/reference": draw(chipsCard)(() => ({
    title: "MCP tool reference",
    facts: [
      `${Object.keys(toolSummaries).length} tools`,
      "Inputs and what each returns"
    ],
    size: 36,
    chips: Object.keys(toolSummaries).map((name) => [name])
  })),
  "/developers/mcp/tools/call": draw(exchangeCard)(() => {
    const { exam } = sample("SC1004")
    return {
      title: "Call an MCP tool yourself",
      facts: ["One JSON-RPC message", "No key"],
      tag: "POST",
      bar: bare(mcpUrl),
      sides: [
        {
          label: "You send",
          code: `"method": "tools/call",
"params": {
  "name": "get_exam",
  "arguments": {
    "code": "SC1004"
  }
}`
        },
        {
          label: "You get",
          code: `"code": "SC1004",
"hasExam": ${Boolean(exam)}${
            exam
              ? `,
"date": "${exam.date}",
"start_time": "${exam.start_time}",
"end_time": "${exam.end_time}"`
              : ""
          }`
        }
      ]
    }
  }),
  "/developers/mcp/limits": draw(numbersCard)(() => ({
    title: "MCP limits and errors",
    facts: ["What you can ask for"],
    columns: 2,
    numbers: [
      {
        value: formatCount(MCP_RATE_LIMIT_PER_MIN),
        label: "requests a minute"
      },
      { value: `${MAX_BODY_KB} KB`, label: "in one request" },
      { value: String(MCP_SEARCH_MAX_LIMIT), label: "modules in one search" },
      { value: String(MCP_EXAMS_MAX_LIMIT), label: "exams in one list" }
    ]
  })),
  "/developers/mcp/troubleshooting": draw(checklistCard)(() => ({
    title: "MCP troubleshooting",
    facts: ["What to check first"],
    checks: [
      "Transport is Streamable HTTP",
      "Authentication is set to none",
      "The connector is on for this chat",
      "You started a new chat"
    ]
  })),

  "/developers/freshness": draw(numbersCard)(async () => {
    const { modules, indexes, exams } = await counts()
    const updated = getLastDataUpdate()
    return {
      title: "Data freshness",
      facts: ["NTU's pages are checked every morning"],
      hero: updated
        ? { label: "Last updated", value: formatUpdatedDate(updated) }
        : { label: "Latest semester", value: LANDING_SEMESTER_LABEL },
      columns: 3,
      numbers: [
        { value: formatCount(modules), label: "modules" },
        { value: formatCount(indexes), label: "class indexes" },
        { value: formatCount(exams), label: "exams" }
      ]
    }
  }),
  "/developers/api": draw(tilesCard)(() => ({
    title: "API reference",
    facts: ["Free", "Read-only", "No key"],
    tiles: PUBLIC_SURFACES.filter(
      ({ kind }) => kind === "rest" || kind === "files"
    )
      .slice(0, 4)
      .map(({ path, name }) => ({ tag: "GET", name: path, text: name }))
  })),
  "/developers/api/modules": draw(codeCard)(() => {
    const { module: m, exam } = sample("SC2001")
    const list = (codes: string[]) =>
      codes.map((code) => `"${code}"`).join(", ")
    const requiredBy = getPrerequisiteGraph().SC2001?.requiredBy ?? []
    return {
      title: "Module API",
      facts: ["One module record as JSON"],
      tag: "GET",
      bar: `${host}/api/modules/SC2001`,
      code: `{
  "title": "${m.title}",
  "prerequisites": [${(m.prerequisite ?? []).map((group) => `[${list(group)}]`).join(", ")}],
  "requiredBy": [${list(requiredBy.slice(0, 4))}${requiredBy.length > 4 ? ", ..." : ""}],
  "exam": ${exam ? `{ "date": "${exam.date}", ... }` : "null"},
  ...
}`
    }
  }),
  "/developers/api/vacancies": draw(vacancyCard)(() => {
    const [index] = Object.keys(sample("SC1004").indexes)
    return {
      title: "Vacancies API",
      facts: [
        `Refreshed every ${VACANCY_INTERVAL_MINUTES.registration} minutes during registration`
      ],
      bar: `${host}/api/vacancies`,
      // A real index with example counts: live ones would be old within minutes.
      code: `"SC1004": {
  "indexes": {
    "${index}": [14, 0]
  }
}`,
      index,
      vacancies: 14,
      waitlist: 0
    }
  }),
  "/developers/api/files": draw(treeCard)(async () => {
    const { indexes, indexesFile, exams, examsFile } = await counts()
    const [{ cohort }] = COHORTS
    return {
      title: "NTU open data files",
      facts: ["Plain JSON", "Free to download"],
      root: `${host}/data/api/`,
      files: [
        ["modules.json", `Every module since ${EARLIEST_YEAR}`],
        [
          `indexes/${indexesFile}.json`,
          `${formatCount(indexes)} class indexes`
        ],
        [`exams/${examsFile}.json`, `${formatCount(exams)} exams`],
        ["calendar.json", "Semester dates and holidays"],
        [`programme-au/${cohort}.json`, "AU for each degree"]
      ]
    }
  }),
  "/developers/data": draw(recordsCard)(() => {
    const { module: m, indexes } = sample("SC1004")
    const [index, all] = Object.entries(indexes)[0]
    // The online weeks list the same class again.
    const slots = [
      ...new Map(
        all
          .toSorted(
            (a, b) =>
              Number(b.venue === "ONLINE") - Number(a.venue === "ONLINE")
          )
          .map((s) => [`${s.type}${s.day}${s.time}`, s])
      ).values()
    ]
    return {
      title: "Data model",
      facts: ["How the records fit together"],
      module: [m.code, m.title],
      index,
      slots: slots.map((s) => ({
        type: getIndexType(s.type),
        text: `${DAYS[s.day]} ${s.time}, ${s.venue}`
      })),
      exam: examText()
    }
  }),
  "/developers/status": draw(statusCard)(() => ({
    title: "API status and limits",
    facts: ["What each code means"],
    codes: STATUS_CODES.flatMap(({ code, short }) =>
      short ? [[code, short] as [string, string]] : []
    )
  })),
  "/developers/discovery": draw(treeCard)(() => ({
    title: "AI discovery files",
    facts: ["For crawlers and AI assistants"],
    root: `${host}/`,
    files: [
      ["robots.txt", "Which pages crawlers may visit"],
      ["sitemap.xml", "The main pages"],
      ["llms.txt", "A short guide for AI assistants"],
      [".well-known/ai-catalog.json", "The datasets and endpoints"],
      [".well-known/webmcp.json", "The browser tools"]
    ]
  })),

  "/developers/webmcp": draw(browserCard)(() => ({
    title: "NTUMods WebMCP",
    facts: ["An assistant for your saved plans", "Early preview"],
    address: `${host}/timetable`,
    blocks: sampleWeek().blocks,
    hours: TIMETABLE_HOURS,
    chat: {
      question: "Do any of my classes clash?",
      tool: webmcpTool("get_timetable"),
      answer: "No, your plan has no clashes."
    }
  })),
  "/developers/webmcp/try": draw(flagCard)(() => ({
    title: "Try WebMCP in Chrome",
    facts: ["Early preview", "For testers and developers"],
    address: "chrome://flags/#enable-webmcp-testing",
    flag: "enable-webmcp-testing",
    next: "Relaunch Chrome, add a test extension, then ask."
  })),
  "/developers/webmcp/tools": draw(chipsCard)(() => ({
    title: "WebMCP tools",
    facts: [`${webmcpToolCount} tools`, "Early preview"],
    size: 34,
    chips: webmcpGroups.map((g) => [g.name, g.tools.length])
  })),
  "/developers/webmcp/tools/data": draw(chipsCard)(() => ({
    title: "WebMCP tools: read data",
    facts: ["None of these change your plans"],
    size: 34,
    chips: webmcpGroupsFor(["Module, index and exam data"])
      .flatMap((g) => g.tools)
      .map((tool) => [tool.name])
  })),
  "/developers/webmcp/tools/plans": draw(browserCard)(() => ({
    title: "WebMCP tools: your plans",
    facts: ["Timetable, sharing, export and grades"],
    address: `${host}/timetable`,
    blocks: [
      ...sampleWeek().blocks,
      { code: "Gym", type: "PRJ", venue: "", day: 1, start: 1080, end: 1140 }
    ],
    hours: { ...TIMETABLE_HOURS, to: 19 },
    chat: {
      question: "Add gym on Monday from 6pm to 7pm",
      tool: webmcpTool("add_custom_block"),
      answer: "Added to your plan."
    }
  }))
}

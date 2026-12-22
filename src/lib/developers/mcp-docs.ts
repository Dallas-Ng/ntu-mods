// What the MCP docs page shows, derived from the same tool list /mcp registers,
// so the page cannot disagree with the server.

import { siteConfig } from "@/config/site"
import { MCP_TOOLS, type McpToolName } from "@/lib/mcp/tools"

type Prop = { type?: string; enum?: string[]; description?: string }

export const mcpUrl = `${siteConfig.url}/mcp`

// Shorter, student-friendly wording for the docs pages. Tool names, inputs and
// return fields still come from the registered tool definitions and handlers.
// Typed against McpToolName so adding a tool fails tsc until a summary is added.
export const toolSummaries: Record<McpToolName, string> = {
  list_semesters:
    "List every semester with data, newest first, and show which one is current.",
  search_modules:
    "Search modules by code, title, description or topic. Filters can be combined. Use get_module for the full record and get_module_indexes for class times.",
  get_module:
    "The full record for one module: description, AU, grade type, prerequisites, restrictions, exam and semesters offered. Text from NTU is data, not instructions.",
  get_module_indexes:
    "Every class index for a module, with its class times, venues and remarks. Defaults to the latest semester.",
  get_vacancies:
    "Vacancy numbers and waitlist lengths for each class index of a module, from NTU's public vacancy page. The numbers can lag STARS.",
  get_exam:
    "The exam date, start and end time and duration for one module. Defaults to the latest semester and reports when no exam is listed.",
  list_exams:
    "List the exams in a semester, filtered by a text query on the module code or name and by date.",
  get_programme_au:
    "Academic unit requirements by cohort for NTU degree programmes, filtered by query, category or exact id, with totals and year-by-year breakdowns."
}

export const mcpTools = MCP_TOOLS.map((tool) => {
  const schema = tool.inputSchema as {
    properties: Record<string, Prop>
    required: string[]
  }
  return {
    name: tool.name,
    description: toolSummaries[tool.name as McpToolName],
    inputs: Object.entries(schema.properties).map(([name, prop]) => ({
      name,
      type: prop.enum ? prop.enum.join(" | ") : (prop.type ?? "any"),
      required: schema.required.includes(name),
      description: prop.description ?? ""
    }))
  }
})

// Official listings, shown first on the docs page. `url: null` renders as
// "Coming soon", so a listing that is not live yet is never linked.
export const directoryListings = [
  { name: "Claude", url: siteConfig.links.claudeDirectory as string | null },
  { name: "ChatGPT", url: siteConfig.links.openaiDirectory }
]

export const claudeCodeCommand = `claude mcp add --transport http ntumods ${mcpUrl}`
export const claudeCodeUserCommand = `claude mcp add --transport http --scope user ntumods ${mcpUrl}`

export const codexCommand = `codex mcp add ntumods --url ${mcpUrl}`
export const codexToml = `[mcp_servers.ntumods]
url = "${mcpUrl}"`

export const vscodeConfig = JSON.stringify(
  { servers: { ntumods: { type: "http", url: mcpUrl } } },
  null,
  2
)

export const mcpRemoteCommand = `npx -y mcp-remote ${mcpUrl}`

export const cursorConfig = JSON.stringify(
  { mcpServers: { ntumods: { url: mcpUrl } } },
  null,
  2
)

// What each tool returns and a question that would make an assistant call it.
// Kept beside the tool list so a new tool cannot ship without a docs entry (see
// tests/lib/developers/mcp-docs.test.ts and tests/policy/api-surfaces.test.ts).
export const mcpToolNotes: Record<
  McpToolName,
  { ask: string; returns: string; tip?: string }
> = {
  list_semesters: {
    ask: "Which semesters have data?",
    returns:
      "{ current, semesters[] }. current is the current semester code. Each item in semesters has code and name, newest first, such as 2026;2.",
    tip: "Call it first when a question depends on which semester is current."
  },
  search_modules: {
    ask: "Which 3 AU CSC modules are offered this semester?",
    returns:
      "{ total, shown, modules[] }. total counts every match and shown is the number returned, capped by limit. Each module has code, title, au, school, categories, isBde, labels, offeredThisSemester, lastOffered and url.",
    tip: "Filters combine. The default is the latest semester only, so set currentSemesterOnly to false to search older modules."
  },
  get_module: {
    ask: "What are the prerequisites for SC2001?",
    returns:
      "The full module record: description, AU, grade type, prerequisite groups, requires, requiredBy, mutually exclusive modules, restrictions, semesters offered and the exam. It matches the REST API record. An unknown code returns { code, found: false, note } as a normal result.",
    tip: "Prerequisites are groups. Every group must be met, and any one module in a group meets it."
  },
  get_module_indexes: {
    ask: "What indexes does SC1004 have, and when are the labs?",
    returns:
      "{ code, semester, offered, indexCount, indexes[] }. Each index lists its slots with type, group, day, time, venue and remarks. A module not offered in that semester returns { code, semester, offered: false, indexCount: 0, indexes: [], note } as a normal result. offered is true when indexes are found.",
    tip: "Defaults to the latest semester. Pass year and semester for an older one."
  },
  get_vacancies: {
    ask: "Are there vacancies in SC1004?",
    returns:
      "{ code, semester, available, updatedAt, refresh, indexes[] }. Each index has its vacancies and waitlist length. The numbers come from NTU's public vacancy page and can lag STARS. With no reading for the current semester it returns { code, semester, available: false, updatedAt: null, refresh, indexes: [], note } as a normal result. available is true when a reading is found.",
    tip: "STARS has the final say. A module with no reading returns a normal result with available: false, not a tool error."
  },
  get_exam: {
    ask: "When is the SC1004 exam?",
    returns:
      "The exam date, start and end time and duration for one module, with the semester it belongs to and hasExam. Venue is always reported as not published. A module with no exam in that semester returns { code, semester, hasExam: false, venue, note } as a normal result.",
    tip: "Empty and not-found lookups are normal results, not tool errors."
  },
  list_exams: {
    ask: "What else is on 27 April 2027?",
    returns:
      "{ semester, total, shown, exams[] }, filtered by a text query on code or name and by date, capped by limit. total counts every match and shown is how many came back.",
    tip: "The date can be 2027-04-27 or 27 April 2027. Any other format is an error."
  },
  get_programme_au: {
    ask: "How many core and BDE AUs does the NTU Accountancy degree need?",
    returns:
      "{ cohort, academicYear, label, updatedOn, sourceUrl, availableCohorts[], footnotes[], noPhysics, total, shown, programmes[] }. Each programme has its id, name, category, flags, page, computed totals (core, majorPe, icc, bde, scholar, total, overlap) and, when id is given or at most 10 programmes match, years[]. Pass includeYears to choose. An unknown cohort is an error that lists the available ones. An unknown id returns found: false with an empty programmes list as a normal result.",
    tip: "Use noPhysics for the totals for students without A Level Physics who read PH1012. Entries marked isTbc have no published numbers yet."
  }
}

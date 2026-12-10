/**
 * The ntumods CLI: a thin client for the public NTUMods MCP server
 * (https://ntumods.com/developers/mcp). Each command calls one MCP tool over
 * streamable HTTP and prints the tool's JSON result. No dependencies, no key.
 */
import { parseArgs } from "node:util"

export const VERSION = "0.1.0"
export const DEFAULT_ENDPOINT = "https://ntumods.com/mcp"

const SEMESTER = { year: { type: "string" }, semester: { type: "string" } }

/**
 * Every command: the MCP tool it calls, its options, and how its positional
 * arguments and options become the tool's arguments.
 */
export const COMMANDS = {
  semesters: {
    tool: "list_semesters",
    usage: "semesters",
    summary: "List every semester with data, newest first.",
    options: {},
    toArgs: () => ({})
  },
  search: {
    tool: "search_modules",
    usage:
      "search [query] [--school CSC] [--category GLOAD] [--level 2] [--au 3] [--topic film] [--no-exam] [--no-prerequisites] [--pass-fail] [--all-semesters] [--limit 25]",
    summary: "Search modules by code, title or description, with filters.",
    options: {
      school: { type: "string" },
      category: { type: "string" },
      level: { type: "string" },
      au: { type: "string" },
      topic: { type: "string" },
      "no-exam": { type: "boolean" },
      "no-prerequisites": { type: "boolean" },
      "pass-fail": { type: "boolean" },
      "all-semesters": { type: "boolean" },
      limit: { type: "string" }
    },
    toArgs: (positionals, values) =>
      compact({
        query: positionals.join(" ") || undefined,
        school: values.school,
        category: values.category?.toUpperCase(),
        level: values.level,
        au: number(values.au, "--au"),
        topic: values.topic,
        noExam: values["no-exam"],
        noPrerequisites: values["no-prerequisites"],
        passFail: values["pass-fail"],
        currentSemesterOnly: values["all-semesters"] ? false : undefined,
        limit: number(values.limit, "--limit")
      })
  },
  module: {
    tool: "get_module",
    usage: "module <code>",
    summary: "One module: title, AU, school, prerequisites and description.",
    options: {},
    toArgs: (positionals) => ({ code: code(positionals) })
  },
  indexes: {
    tool: "get_module_indexes",
    usage: "indexes <code> [--year 2026] [--semester 2]",
    summary: "A module's class indexes with days, times and venues.",
    options: SEMESTER,
    toArgs: (positionals, values) =>
      compact({
        code: code(positionals),
        year: values.year,
        semester: values.semester
      })
  },
  vacancies: {
    tool: "get_vacancies",
    usage: "vacancies <code>",
    summary:
      "Vacancies and waitlists for a module's indexes, when NTU publishes them.",
    options: {},
    toArgs: (positionals) => ({ code: code(positionals) })
  },
  exam: {
    tool: "get_exam",
    usage: "exam <code> [--year 2026] [--semester 2]",
    summary: "A module's exam date, time and duration.",
    options: SEMESTER,
    toArgs: (positionals, values) =>
      compact({
        code: code(positionals),
        year: values.year,
        semester: values.semester
      })
  },
  exams: {
    tool: "list_exams",
    usage:
      "exams [query] [--date 2026-11-20] [--year 2026] [--semester 2] [--limit 50]",
    summary: "List exams, optionally by module text or date.",
    options: {
      ...SEMESTER,
      date: { type: "string" },
      limit: { type: "string" }
    },
    toArgs: (positionals, values) =>
      compact({
        query: positionals.join(" ") || undefined,
        date: values.date,
        year: values.year,
        semester: values.semester,
        limit: number(values.limit, "--limit")
      })
  }
}

const GLOBAL_OPTIONS = {
  endpoint: { type: "string" },
  raw: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" }
}

export class UsageError extends Error {}

function compact(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined)
  )
}

function number(value, flag) {
  if (value === undefined) return undefined
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) throw new UsageError(`${flag} must be a number`)
  return parsed
}

function code(positionals) {
  if (positionals.length !== 1) {
    throw new UsageError("Give exactly one module code, for example SC1003")
  }
  return positionals[0].toUpperCase()
}

export function helpText() {
  const width = Math.max(...Object.keys(COMMANDS).map((name) => name.length))
  const commands = Object.entries(COMMANDS)
    .map(([name, { summary }]) => `  ${name.padEnd(width)}  ${summary}`)
    .join("\n")
  return `ntumods ${VERSION}: NTU modules, class indexes and exams from NTUMods.

Usage: ntumods <command> [arguments] [options]

Commands:
${commands}
  ${"tools".padEnd(width)}  List the MCP tools this CLI can call.
  ${"call".padEnd(width)}  Call any MCP tool: ntumods call <tool> ['{"json":"args"}']

Options:
  --endpoint <url>  MCP server to use (default ${DEFAULT_ENDPOINT},
                    or the NTUMODS_MCP_URL environment variable)
  --raw             Print the tool's text exactly as returned
  -h, --help        Show help, or help for one command
  -v, --version     Show the version

Examples:
  ntumods search "data structures" --limit 5
  ntumods module SC1003
  ntumods indexes MH1810 --year 2026 --semester 2
  ntumods exam SC2001

Free and read-only; no API key needed. Data can be out of date, so confirm
anything that matters in STARS. Docs: https://ntumods.com/developers
`
}

/**
 * Turns command-line arguments into one JSON-RPC request, or a local action
 * (help, version). Throws UsageError for bad input.
 */
export function parseCommand(argv) {
  const [name, ...rest] = argv
  if (!name || name === "help" || name === "--help" || name === "-h") {
    return { kind: "help" }
  }
  if (name === "--version" || name === "-v") return { kind: "version" }

  if (name === "tools") {
    const { values } = parseArgs({ args: rest, options: GLOBAL_OPTIONS })
    if (values.help) return { kind: "help" }
    return { kind: "list", values }
  }

  if (name === "call") {
    const { values, positionals } = parseArgs({
      args: rest,
      options: GLOBAL_OPTIONS,
      allowPositionals: true
    })
    if (values.help) return { kind: "help" }
    const [tool, json] = positionals
    if (!tool) throw new UsageError("Name a tool, for example: call get_module")
    let args = {}
    if (json !== undefined) {
      try {
        args = JSON.parse(json)
      } catch {
        throw new UsageError("Tool arguments must be a JSON object")
      }
      if (!args || typeof args !== "object" || Array.isArray(args)) {
        throw new UsageError("Tool arguments must be a JSON object")
      }
    }
    return { kind: "call", tool, args, values }
  }

  const command = COMMANDS[name]
  if (!command) {
    throw new UsageError(`Unknown command "${name}". Run ntumods --help.`)
  }
  let parsed
  try {
    parsed = parseArgs({
      args: rest,
      options: { ...GLOBAL_OPTIONS, ...command.options },
      allowPositionals: true
    })
  } catch (error) {
    throw new UsageError(error.message)
  }
  const { values, positionals } = parsed
  if (values.help) return { kind: "help", usage: `ntumods ${command.usage}` }
  return {
    kind: "call",
    tool: command.tool,
    args: command.toArgs(positionals, values),
    values
  }
}

/**
 * Reads a streamable HTTP response body: either plain JSON or a server-sent
 * event stream whose `message` events carry JSON-RPC messages. Returns the
 * message that answers `id`.
 */
export function readRpcResponse(body, contentType, id) {
  const messages = []
  if (/^text\/event-stream/i.test(contentType ?? "")) {
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n")
      if (data) messages.push(JSON.parse(data))
    }
  } else {
    const parsed = JSON.parse(body)
    messages.push(...(Array.isArray(parsed) ? parsed : [parsed]))
  }
  const answer = messages.find((message) => message?.id === id)
  if (!answer) throw new Error("The server sent no response to the request")
  return answer
}

async function rpc({ endpoint, method, params, fetchImpl }) {
  const id = 1
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": `ntumods-cli/${VERSION}`
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params })
  })
  const body = await response.text()
  if (!response.ok) {
    const retry = response.headers.get("retry-after")
    throw new Error(
      `HTTP ${response.status} from ${endpoint}` +
        (retry ? `. Retry after ${retry} seconds.` : "")
    )
  }
  const message = readRpcResponse(
    body,
    response.headers.get("content-type"),
    id
  )
  if (message.error) throw new Error(message.error.message ?? "MCP error")
  return message.result
}

/** Pretty-prints JSON text; leaves anything else as it is. */
function format(text, raw) {
  if (raw) return text
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

/**
 * Runs the CLI and returns its exit code: 0 on success, 1 when the tool or
 * server reports an error, 2 for bad usage.
 *
 * @param {string[]} argv
 * @param {{
 *   fetchImpl?: (url: string, init: RequestInit) => Promise<Response>
 *   stdout?: (text: string) => void
 *   stderr?: (text: string) => void
 *   env?: Record<string, string | undefined>
 * }} [io]
 * @returns {Promise<number>}
 */
export async function run(
  argv,
  {
    fetchImpl = globalThis.fetch,
    stdout = (text) => process.stdout.write(`${text}\n`),
    stderr = (text) => process.stderr.write(`${text}\n`),
    env = process.env
  } = {}
) {
  let command
  try {
    command = parseCommand(argv)
  } catch (error) {
    if (!(error instanceof UsageError)) throw error
    stderr(`ntumods: ${error.message}`)
    return 2
  }

  if (command.kind === "help") {
    stdout(command.usage ? `Usage: ${command.usage}` : helpText())
    return 0
  }
  if (command.kind === "version") {
    stdout(VERSION)
    return 0
  }

  const endpoint =
    command.values.endpoint ?? env.NTUMODS_MCP_URL ?? DEFAULT_ENDPOINT

  try {
    if (command.kind === "list") {
      const result = await rpc({ endpoint, method: "tools/list", fetchImpl })
      for (const tool of result.tools ?? []) {
        stdout(`${tool.name}: ${tool.description ?? ""}`)
      }
      return 0
    }

    const result = await rpc({
      endpoint,
      method: "tools/call",
      params: { name: command.tool, arguments: command.args },
      fetchImpl
    })
    const text = (result.content ?? [])
      .filter((part) => part.type === "text")
      .map((part) => format(part.text, command.values.raw))
      .join("\n")
    if (result.isError) {
      stderr(text || "The tool reported an error")
      return 1
    }
    stdout(text)
    return 0
  } catch (error) {
    stderr(`ntumods: ${error.message}`)
    return 1
  }
}

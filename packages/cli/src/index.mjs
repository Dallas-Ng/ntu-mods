/**
 * The ntumods CLI: a thin client for the public NTUMods MCP server. Commands
 * and options come from the server's own tool list, so they never drift.
 */
export const VERSION = "0.1.0"
export const DEFAULT_ENDPOINT = "https://ntumods.com/mcp"

class UsageError extends Error {}

/** One JSON-RPC call over streamable HTTP (JSON or server-sent events). */
export async function rpc(endpoint, method, params, fetchImpl = fetch) {
  const res = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": `ntumods-cli/${VERSION}`
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  })
  const body = await res.text()
  if (!res.ok) {
    const retry = res.headers.get("retry-after")
    throw new Error(
      `HTTP ${res.status}${retry ? `, retry after ${retry}s` : ""}`
    )
  }
  const messages = /event-stream/.test(res.headers.get("content-type") ?? "")
    ? body
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => JSON.parse(l.slice(5)))
    : [JSON.parse(body)]
  const reply = messages.find((m) => m.id === 1)
  if (!reply) throw new Error("The server sent no response")
  if (reply.error) throw new Error(reply.error.message)
  return reply.result
}

/** A tool by its full name or its last words: `indexes` is get_module_indexes. */
export const findTool = (tools, name) => {
  const n = name.replace(/-/g, "_")
  return tools.find((t) => t.name === n || t.name.endsWith(`_${n}`))
}

/**
 * `--some-flag value` sets someFlag, typed by the tool's input schema; a bare
 * boolean flag is true. Positional words fill the first required argument, or
 * `query`.
 */
export function toArguments(tool, argv) {
  const props = tool.inputSchema?.properties ?? {}
  const args = {}
  const words = []
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) {
      words.push(argv[i])
      continue
    }
    const key = argv[i].slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())
    const type = props[key]?.type
    if (!type) throw new UsageError(`${tool.name} has no option ${argv[i]}`)
    if (type === "boolean") {
      const next = argv[i + 1]
      args[key] = next !== "false"
      if (next === "true" || next === "false") i++
      continue
    }
    const value = argv[++i]
    if (value === undefined)
      throw new UsageError(`${argv[i - 1]} needs a value`)
    args[key] = type === "number" || type === "integer" ? Number(value) : value
  }
  if (words.length) {
    const key = tool.inputSchema?.required?.[0] ?? (props.query && "query")
    if (!key) throw new UsageError(`${tool.name} takes no positional argument`)
    args[key] = words.join(" ")
  }
  return args
}

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

const toolHelp = (t) =>
  `${t.name}: ${t.description}\nOptions: ${
    Object.keys(t.inputSchema?.properties ?? {})
      .map((k) => `--${kebab(k)}`)
      .join(" ") || "none"
  }`

const help = (
  tools
) => `ntumods ${VERSION}: NTU modules, class indexes and exams from NTUMods.

Usage: ntumods <tool> [text] [--option value]   (a tool's last words are enough: indexes, exam)
Examples: ntumods module SC1003 | ntumods modules film --no-exam | ntumods exam SC2001

Tools:
${tools.map((t) => `  ${t.name}`).join("\n")}

Free, read-only, no API key. Set NTUMODS_MCP_URL to use another server.`

/** Runs the CLI. Exit code: 0 ok, 1 server or tool error, 2 bad usage. */
export async function run(
  argv,
  {
    fetchImpl = fetch,
    out = console.log,
    err = console.error,
    env = process.env
  } = {}
) {
  if (argv[0] === "--version" || argv[0] === "-v") return (out(VERSION), 0)
  const endpoint = env.NTUMODS_MCP_URL ?? DEFAULT_ENDPOINT
  try {
    const { tools } = await rpc(endpoint, "tools/list", undefined, fetchImpl)
    const [name, ...rest] = argv
    if (!name || name === "help" || name === "--help" || name === "-h")
      return (out(help(tools)), 0)
    const tool = findTool(tools, name)
    if (!tool)
      throw new UsageError(`Unknown tool "${name}". Run ntumods --help.`)
    if (rest.includes("--help")) return (out(toolHelp(tool)), 0)
    const result = await rpc(
      endpoint,
      "tools/call",
      { name: tool.name, arguments: toArguments(tool, rest) },
      fetchImpl
    )
    const text = (result.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => {
        try {
          return JSON.stringify(JSON.parse(c.text), null, 2)
        } catch {
          return c.text
        }
      })
      .join("\n")
    if (result.isError) return (err(text), 1)
    return (out(text), 0)
  } catch (error) {
    err(`ntumods: ${error.message}`)
    return error instanceof UsageError ? 2 : 1
  }
}

/**
 * The ntumods CLI: a thin client for the public NTUMods MCP server. Commands
 * and option types come from the server's own tool list, so they never drift.
 */
export const VERSION = "0.1.0"

async function rpc(env, fetchImpl, method, params) {
  const res = await fetchImpl(
    env.NTUMODS_MCP_URL ?? "https://ntumods.com/mcp",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream"
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
    }
  )
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  // Streamable HTTP answers with JSON or with server-sent `data:` lines.
  const reply = (await res.text())
    .split("\n")
    .map((line) => line.replace(/^data: ?/, ""))
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line))
    .find((m) => m.id === 1)
  if (reply?.error) throw new Error(reply.error.message)
  return reply.result
}

/** A tool by its full name or its last words: `indexes` is get_module_indexes. */
export const findTool = (tools, name) =>
  tools.find((t) => t.name === name || t.name.endsWith(`_${name}`))

/**
 * `--no-exam` sets noExam, typed by the tool's input schema; a bare boolean is
 * true. Other words fill the first required argument, or `query`.
 */
export function toArguments({ inputSchema: schema }, argv) {
  const args = {}
  const words = []
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) {
      words.push(argv[i])
      continue
    }
    const key = argv[i].slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())
    const type = schema.properties?.[key]?.type
    if (!type) throw new Error(`Unknown option ${argv[i]}`)
    if (type !== "boolean")
      args[key] = type === "string" ? argv[++i] : Number(argv[++i])
    else
      args[key] = /^(true|false)$/.test(argv[i + 1])
        ? argv[++i] === "true"
        : true
  }
  if (words.length) args[schema.required?.[0] ?? "query"] = words.join(" ")
  return args
}

/** Runs the CLI and returns the exit code: 0 on success, 1 on any error. */
export async function run(
  [name, ...rest],
  {
    fetchImpl = fetch,
    out = console.log,
    err = console.error,
    env = process.env
  } = {}
) {
  try {
    if (name === "--version") return (out(VERSION), 0)
    const { tools } = await rpc(env, fetchImpl, "tools/list")
    const tool = name && findTool(tools, name)
    if (!tool) {
      out(`Usage: ntumods <tool> [text] [--option value]
Examples: ntumods module SC1003, ntumods modules film --no-exam
Tools: ${tools.map((t) => t.name).join(", ")}`)
      return name && name !== "--help" ? 1 : 0
    }
    const result = await rpc(env, fetchImpl, "tools/call", {
      name: tool.name,
      arguments: toArguments(tool, rest)
    })
    const text = result.content.map((c) => c.text).join("\n")
    let pretty = text
    try {
      pretty = JSON.stringify(JSON.parse(text), null, 2)
    } catch {}
    ;(result.isError ? err : out)(pretty)
    return result.isError ? 1 : 0
  } catch (error) {
    err(`ntumods: ${error.message}`)
    return 1
  }
}

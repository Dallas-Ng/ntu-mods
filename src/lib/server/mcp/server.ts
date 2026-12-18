import {
  CLIENT_INFO_META_KEY,
  fromJsonSchema,
  McpServer,
  type JsonSchemaType,
  type McpRequestContext
} from "@modelcontextprotocol/server"

import { MCP_TOOLS, type McpToolName } from "@/lib/mcp/tools"
import type { Args } from "@/lib/mcp/validate"
import { recordApiMetric, uaProduct } from "@/lib/server/metrics"
import { isToolError } from "@/lib/webmcp/core"

import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  newSessionId,
  toolCallClientProperties,
  toolProperties,
  type McpCapture
} from "./analytics"
import type { McpHandlers } from "./handlers"

// Compiled once per isolate on the first MCP request, so non-MCP cold starts
// pay nothing for schema compilation. The schemas never change after that.
let schemas: Map<string, ReturnType<typeof fromJsonSchema>> | null = null
const getSchemas = () =>
  (schemas ??= new Map(
    MCP_TOOLS.map((t) => [
      t.name,
      fromJsonSchema(t.inputSchema as JsonSchemaType)
    ])
  ))

const text = (value: string, isError = false) => ({
  content: [{ type: "text" as const, text: value }],
  ...(isError ? { isError: true } : {})
})

/**
 * One log line per call. Never the arguments: search queries are free text
 * typed by students. `client` is the MCP client name, else the User-Agent
 * product, cut short so it cannot bloat the logs.
 */
export function logCall(
  tool: string,
  status: "ok" | "tool_error" | "error",
  ms: number,
  client: string | undefined
) {
  console.log(
    JSON.stringify({
      tool,
      status,
      ms,
      client: typeof client === "string" ? client.slice(0, 40) : ""
    })
  )
}

/**
 * A fresh server per request, as stateless serving needs. `capture` sends one
 * PostHog `$mcp_tool_call` per finished call; `reportError` sends unexpected
 * failures to error tracking; `metrics` gets one Analytics Engine point per
 * finished call (src/lib/server/metrics.ts).
 */
export function createMcpServer(
  handlers: McpHandlers,
  capture?: McpCapture,
  reportError?: (error: unknown, properties: Record<string, unknown>) => void,
  metrics?: AnalyticsEngineDataset
) {
  const server = new McpServer({
    name: MCP_SERVER_NAME,
    version: MCP_SERVER_VERSION
  })
  const schemas = getSchemas()

  for (const tool of MCP_TOOLS) {
    const run = handlers[tool.name as McpToolName] as (a: Args) => unknown

    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: schemas.get(tool.name)!,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false
        }
      },
      async (args, ctx) => {
        const timestamp = new Date()
        const started = performance.now()
        const meta = ctx.mcpReq.envelope as Record<string, unknown> | undefined
        const headers = ctx.http?.req?.headers
        const metaName = (
          meta?.[CLIENT_INFO_META_KEY] as { name?: unknown } | undefined
        )?.name
        const client =
          typeof metaName === "string" ? metaName : uaProduct(headers)
        const sessionId = newSessionId()

        const finish = (
          status: "ok" | "tool_error" | "error",
          errorType?: string
        ) => {
          const ms = Math.round(performance.now() - started)
          logCall(tool.name, status, ms, client)
          recordApiMetric(metrics, {
            surface: "mcp",
            route: tool.name,
            outcome: status,
            client,
            durationMs: ms
          })
          capture?.("$mcp_tool_call", sessionId, timestamp, {
            ...toolCallClientProperties(meta, headers),
            ...toolProperties(tool.name, tool.description),
            $mcp_is_error: status !== "ok",
            $mcp_duration_ms: ms,
            $mcp_error_type: errorType
          })
        }

        try {
          const result = await run((args ?? {}) as Args)
          finish("ok")
          return text(JSON.stringify(result))
        } catch (error) {
          if (isToolError(error)) {
            finish("tool_error", "ToolError")
            return text(error.message, true)
          }
          if (reportError) {
            reportError(error, {
              $session_id: sessionId,
              $mcp_tool_name: tool.name,
              $exception_source: "mcp.tool_call"
            })
          } else {
            console.error(`[mcp] ${tool.name} failed`, error)
          }
          finish("error", "internal")
          return text("The tool failed unexpectedly.", true)
        }
      }
    )
  }
  return server
}

export type { McpRequestContext }

import {
  CLIENT_CAPABILITIES_META_KEY,
  CLIENT_INFO_META_KEY,
  PROTOCOL_VERSION_META_KEY
} from "@modelcontextprotocol/server"
import { uuidv7 } from "posthog-node"

import { createPostHogClient } from "@/lib/posthog-server"

// PostHog MCP Analytics, hand-rolled per
// https://posthog.com/docs/mcp-analytics/installation/other-languages
// (@posthog/mcp targets the Node SDK v1 server, not this Workers handler).
// Privacy: never arguments, results, error messages or a `context`/intent
// argument. Search queries are free text typed by students, and every string
// sent would need the guide's redaction pass first.

export const MCP_SERVER_NAME = "ntumods"
export const MCP_SERVER_VERSION = "1.1.0"

const MAX_LABEL = 256
const MAX_TEXT = 2048
const MAX_CAPABILITIES = 32
const MAX_CAPABILITY = 128

export type McpEventName = "$mcp_tool_call" | "$mcp_initialize"
export type McpCapture = (
  event: McpEventName,
  sessionId: string,
  timestamp: Date,
  properties: Record<string, unknown>
) => void

const label = (value: unknown, max = MAX_LABEL) =>
  typeof value === "string" && value.trim() ? value.slice(0, max) : undefined

/**
 * Every request gets a fresh session. The server is stateless and issues no
 * Mcp-Session-Id, so nothing ties two requests to one conversation, and
 * credentials or IPs must never stand in for one.
 */
export const newSessionId = () => `ses_${uuidv7()}`

/** Sorted, unique `key` and `key.child` entries, as the event reference asks. */
export function capabilityList(capabilities: unknown): string[] | undefined {
  if (!capabilities || typeof capabilities !== "object") return undefined
  const out = new Set<string>()
  for (const [key, value] of Object.entries(capabilities)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue
    out.add(key)
    for (const child of Object.keys(value)) out.add(`${key}.${child}`)
  }
  const list = [...out]
    .filter((entry) => [...entry].length <= MAX_CAPABILITY)
    .sort()
    .slice(0, MAX_CAPABILITIES)
  return list.length ? list : undefined
}

/** Client properties shared by both events; undefined values are dropped. */
export function clientProperties(source: {
  clientInfo?: unknown
  protocolVersion?: unknown
  capabilities?: unknown
  headers?: Headers
}) {
  const info = (source.clientInfo ?? {}) as {
    name?: unknown
    version?: unknown
  }
  return {
    $mcp_source: "posthog_mcp_analytics",
    $mcp_server_name: MCP_SERVER_NAME,
    $mcp_server_version: MCP_SERVER_VERSION,
    $mcp_client_name: label(info.name),
    $mcp_client_version: label(info.version),
    $mcp_protocol_version: label(
      source.protocolVersion ?? source.headers?.get("mcp-protocol-version")
    ),
    $mcp_client_capabilities: capabilityList(source.capabilities),
    $mcp_client_user_agent: label(source.headers?.get("user-agent")),
    $mcp_vendor_client: label(source.headers?.get("x-anthropic-client"))
  }
}

/** Client properties for a tools/call, read from the request's `_meta`. */
export const toolCallClientProperties = (
  meta: Record<string, unknown> | undefined,
  headers: Headers | undefined
) =>
  clientProperties({
    clientInfo: meta?.[CLIENT_INFO_META_KEY],
    protocolVersion: meta?.[PROTOCOL_VERSION_META_KEY],
    capabilities: meta?.[CLIENT_CAPABILITIES_META_KEY],
    headers
  })

export const toolProperties = (name: string, description: string) => ({
  $mcp_tool_name: label(name),
  $mcp_resource_name: label(name),
  $mcp_tool_description: label(description, MAX_TEXT)
})

const withoutUndefined = (properties: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(properties).filter(([, value]) => value !== undefined)
  )

/**
 * Returns a capture function, or undefined without a token (local dev, forks,
 * tests). Sends after the response via waitUntil and swallows every failure:
 * analytics must never change what the client receives.
 */
export function createMcpCapture(
  token: string | undefined,
  waitUntil: (promise: Promise<unknown>) => void
): McpCapture | undefined {
  if (!token) return undefined
  return (event, sessionId, timestamp, properties) => {
    try {
      const posthog = createPostHogClient(token)
      posthog.capture({
        event,
        // Anonymous callers: the session is the distinct ID, with no person
        // profile. disableGeoip because the IP PostHog sees is the Worker's.
        distinctId: sessionId,
        timestamp,
        disableGeoip: true,
        options: { process_person_profile: false },
        properties: withoutUndefined({ ...properties, $session_id: sessionId })
      })
      waitUntil(
        posthog.shutdown().catch((error: unknown) => {
          console.error("[mcp] analytics send failed", error)
        })
      )
    } catch (error) {
      console.error("[mcp] analytics capture failed", error)
    }
  }
}

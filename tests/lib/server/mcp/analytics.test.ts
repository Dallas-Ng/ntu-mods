import { describe, expect, it, vi } from "vitest"

const capture = vi.fn()
const shutdown = vi.fn(() => Promise.resolve())
vi.mock("@/lib/posthog-server", () => ({
  createPostHogClient: () => ({ capture, shutdown })
}))

// Another test file may have loaded the real client already
vi.resetModules()
const { capabilityList, clientProperties, createMcpCapture, newSessionId } =
  await import("@/lib/server/mcp/analytics")

describe("capabilityList", () => {
  it("lists object keys and their children, sorted and unique", () => {
    expect(
      capabilityList({
        sampling: {},
        roots: { listChanged: true },
        experimental: null,
        flag: true
      })
    ).toEqual(["roots", "roots.listChanged", "sampling"])
  })

  it("is undefined when nothing counts", () => {
    expect(capabilityList(undefined)).toBeUndefined()
    expect(capabilityList({ flag: true })).toBeUndefined()
  })
})

describe("clientProperties", () => {
  it("reads clientInfo, protocol version and headers, cut to 256", () => {
    const props = clientProperties({
      clientInfo: { name: "claude-ai", version: "x".repeat(300) },
      headers: new Headers({
        "user-agent": "Claude-User",
        "mcp-protocol-version": "2025-06-18",
        "x-anthropic-client": "claude.ai"
      })
    })
    expect(props).toMatchObject({
      $mcp_source: "posthog_mcp_analytics",
      $mcp_server_name: "ntumods",
      $mcp_client_name: "claude-ai",
      $mcp_protocol_version: "2025-06-18",
      $mcp_client_user_agent: "Claude-User",
      $mcp_vendor_client: "claude.ai"
    })
    expect(props.$mcp_client_version).toHaveLength(256)
  })
})

describe("createMcpCapture", () => {
  it("sends an anonymous event keyed by the session and flushes later", () => {
    const waitUntil = vi.fn()
    const send = createMcpCapture("phc_test", waitUntil)!
    const sessionId = newSessionId()
    const timestamp = new Date(0)
    send("$mcp_tool_call", sessionId, timestamp, {
      $mcp_is_error: false,
      $mcp_error_type: undefined
    })

    expect(sessionId).toMatch(/^ses_[0-9a-f-]{36}$/)
    expect(capture).toHaveBeenCalledWith({
      event: "$mcp_tool_call",
      distinctId: sessionId,
      timestamp,
      disableGeoip: true,
      options: { process_person_profile: false },
      properties: { $mcp_is_error: false, $session_id: sessionId }
    })
    expect(waitUntil).toHaveBeenCalledTimes(1)
  })

  it("never throws into the request", () => {
    capture.mockImplementationOnce(() => {
      throw new Error("boom")
    })
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const send = createMcpCapture("phc_test", vi.fn())!
    expect(() =>
      send("$mcp_initialize", newSessionId(), new Date(), {})
    ).not.toThrow()
    error.mockRestore()
  })
})

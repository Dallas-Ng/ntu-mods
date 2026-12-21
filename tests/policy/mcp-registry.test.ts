import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { MCP_SERVER_VERSION } from "@/lib/server/mcp/analytics"

const server = JSON.parse(
  readFileSync(path.join(__dirname, "../../server.json"), "utf8")
)

describe("MCP registry manifest", () => {
  it("keeps version in sync with the MCP server", () => {
    expect(server.version).toBe(MCP_SERVER_VERSION)
  })

  it("points at the public server and remote endpoint", () => {
    expect(server.name).toBe("com.ntumods/mcp")
    expect(server.remotes).toContainEqual({
      type: "streamable-http",
      url: "https://ntumods.com/mcp"
    })
  })
})

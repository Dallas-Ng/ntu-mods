import { describe, expect, it } from "vitest"

import { MAX_QUERY_LENGTH } from "@/lib/mcp/limits"
import { MCP_TOOLS } from "@/lib/mcp/tools"
import { PROGRAMME_AU_PARAMS } from "@/lib/mcp/validate"
import { buildOpenApi } from "@/lib/openapi"

// Shared names across REST and the AI tools: docs/mcp.md#shared-names.

const inputs = (name: string) =>
  MCP_TOOLS.find((tool) => tool.name === name)!.inputSchema
    .properties as Record<string, { maxLength?: number }>

describe("API and tool input names", () => {
  it("gives /api/programme-au and get_programme_au the same inputs", () => {
    const spec = buildOpenApi({
      indexSemester: "2026_2",
      examSemester: "2026_2"
    })
    const documented = spec.paths["/api/programme-au"].get.parameters.map(
      (parameter: { name: string }) => parameter.name
    )
    const accepted = [...PROGRAMME_AU_PARAMS].sort()
    expect(documented.sort()).toEqual(accepted)
    expect(Object.keys(inputs("get_programme_au")).sort()).toEqual(accepted)
  })

  it("limits query length wherever a tool takes one", () => {
    const withQuery = MCP_TOOLS.filter((tool) => "query" in inputs(tool.name))
    expect(withQuery.length).toBeGreaterThan(0)
    for (const tool of withQuery) {
      expect(inputs(tool.name).query.maxLength, tool.name).toBe(
        MAX_QUERY_LENGTH
      )
    }
  })

  it("pairs year and semester inputs on every tool", () => {
    for (const tool of MCP_TOOLS) {
      const properties = inputs(tool.name)
      expect(
        "semester" in properties,
        `${tool.name} takes year without semester`
      ).toBe("year" in properties)
      expect(
        "year" in properties,
        `${tool.name} takes semester without year`
      ).toBe("semester" in properties)
    }
  })
})

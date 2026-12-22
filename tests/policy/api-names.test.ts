import { readFileSync } from "node:fs"
import path from "node:path"

import { describe, expect, it } from "vitest"

import { PUBLIC_SURFACES } from "@/lib/developers/surfaces"
import { MAX_QUERY_LENGTH } from "@/lib/mcp/limits"
import { MCP_TOOLS } from "@/lib/mcp/tools"
import { PROGRAMME_AU_PARAMS } from "@/lib/mcp/validate"
import { buildOpenApi } from "@/lib/openapi"

// REST and the AI tools share names, so what works in one works in the others.

const spec = buildOpenApi({ indexSemester: "2026_2", examSemester: "2026_2" })

const inputs = (name: string) =>
  MCP_TOOLS.find((tool) => tool.name === name)!.inputSchema
    .properties as Record<string, { maxLength?: number }>

describe("API and tool input names", () => {
  // A route that names an MCP tool in withApiMetric() serves the same data as it.
  const twins = PUBLIC_SURFACES.flatMap((surface) => {
    if (!surface.routeFile) return []
    const source = readFileSync(
      path.join(process.cwd(), "src/astro/pages/api", surface.routeFile),
      "utf8"
    )
    const route = /withApiMetric\(\s*"\w+",\s*"(\w+)"/.exec(source)?.[1]
    const tool = MCP_TOOLS.find(({ name }) => name === route)
    return tool ? [{ path: surface.path, tool: tool.name }] : []
  })

  it("finds the REST routes that mirror a tool", () => {
    expect(twins).toContainEqual({
      path: "/api/programme-au",
      tool: "get_programme_au"
    })
  })

  it.each(twins)("gives $path and $tool the same inputs", ({ path, tool }) => {
    const operation = (
      spec.paths as unknown as Record<
        string,
        { get: { parameters: { name: string }[] } }
      >
    )[path].get
    expect(operation.parameters.map(({ name }) => name).sort()).toEqual(
      Object.keys(inputs(tool)).sort()
    )
  })

  it("accepts exactly the documented /api/programme-au parameters", () => {
    expect(Object.keys(inputs("get_programme_au")).sort()).toEqual(
      [...PROGRAMME_AU_PARAMS].sort()
    )
  })

  it("covers every tool on the MCP limits page", () => {
    const page = readFileSync(
      path.join(process.cwd(), "src/astro/pages/developers/mcp/limits.astro"),
      "utf8"
    )
    const missing = MCP_TOOLS.filter(
      ({ name }) => !page.includes(`\`${name}\``)
    )
    expect(
      missing.map(({ name }) => name),
      "Add the tool to a row in limits.astro, and check the Semester row is still true for it"
    ).toEqual([])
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

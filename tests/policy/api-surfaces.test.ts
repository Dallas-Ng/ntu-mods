import { readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { mcpToolNotes, toolSummaries } from "@/lib/developers/mcp-docs"
import {
  INTERNAL_API_ROUTES,
  OPEN_DATA_FILES,
  PUBLIC_SURFACES
} from "@/lib/developers/surfaces"
import { MCP_TOOL_NAMES } from "@/lib/mcp/tools"
import { buildOpenApi } from "@/lib/openapi"

const API_DIR = path.join(process.cwd(), "src/astro/pages/api")

function walkApiRoutes(dir: string, prefix = ""): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      found.push(...walkApiRoutes(path.join(dir, entry.name), rel))
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      found.push(rel)
    }
  }
  return found.sort()
}

const spec = buildOpenApi({ indexSemester: "2026_2", examSemester: "2026_2" })
const openApiPaths = Object.keys(spec.paths)
const openApiApiAndDataPaths = openApiPaths.filter(
  (p) => p.startsWith("/api/") || p.startsWith("/data/api/")
)

describe("API surface registry", () => {
  it("accounts for every route under src/astro/pages/api/", () => {
    const diskRoutes = walkApiRoutes(API_DIR)
    const publicRoutes = new Set<string>(
      PUBLIC_SURFACES.flatMap((s) => (s.routeFile ? [s.routeFile] : []))
    )
    const internalRoutes = new Set(Object.keys(INTERNAL_API_ROUTES))

    const overlap = [...publicRoutes].filter((r) => internalRoutes.has(r))
    expect(
      overlap,
      `Route(s) listed in both PUBLIC_SURFACES and INTERNAL_API_ROUTES: ${overlap.join(", ")}`
    ).toEqual([])

    const unregistered = diskRoutes.filter(
      (r) => !publicRoutes.has(r) && !internalRoutes.has(r)
    )
    expect(
      unregistered,
      `Unregistered API route(s) under src/astro/pages/api/: ${unregistered.join(", ")}. Add each to PUBLIC_SURFACES or INTERNAL_API_ROUTES in src/lib/developers/surfaces.ts.`
    ).toEqual([])

    const diskSet = new Set(diskRoutes)
    const stale = [...publicRoutes, ...internalRoutes].filter(
      (r) => !diskSet.has(r)
    )
    expect(
      stale,
      `Stale routeFile entry in src/lib/developers/surfaces.ts (file does not exist under src/astro/pages/api/): ${stale.join(", ")}`
    ).toEqual([])
  })

  it("stays in two-way sync with OpenAPI /api/* and /data/api/* paths", () => {
    const registeredPaths = new Set<string>([
      ...PUBLIC_SURFACES.flatMap((s) => (s.openApiPath ? [s.openApiPath] : [])),
      ...OPEN_DATA_FILES.map((f) => f.openApiPath)
    ])
    const openApiSet = new Set(openApiApiAndDataPaths)

    const missingFromOpenApi = [...registeredPaths].filter(
      (p) => !openApiSet.has(p)
    )
    expect(
      missingFromOpenApi,
      `Registered surface/data path(s) missing from src/lib/openapi.ts: ${missingFromOpenApi.join(", ")}. Add the operation to buildOpenApi() or update openApiPath in src/lib/developers/surfaces.ts.`
    ).toEqual([])

    const missingFromRegistry = openApiApiAndDataPaths.filter(
      (p) => !registeredPaths.has(p)
    )
    expect(
      missingFromRegistry,
      `OpenAPI path(s) missing from src/lib/developers/surfaces.ts: ${missingFromRegistry.join(", ")}. Add an entry to PUBLIC_SURFACES or OPEN_DATA_FILES.`
    ).toEqual([])
  })

  it("uses valid OpenAPI tags, MCP tool names and unique identifiers", () => {
    const validTags = new Set(spec.tags.map((t) => t.name))
    const validTools = new Set<string>(MCP_TOOL_NAMES)

    for (const surface of PUBLIC_SURFACES) {
      if (surface.openApiGroup) {
        expect(
          validTags.has(surface.openApiGroup),
          `Surface "${surface.id}" references unknown OpenAPI tag "${surface.openApiGroup}".`
        ).toBe(true)
      }
      for (const tool of surface.mcpTools ?? []) {
        expect(
          validTools.has(tool),
          `Surface "${surface.id}" references unknown MCP tool "${tool}".`
        ).toBe(true)
      }
    }

    const surfaceIds = PUBLIC_SURFACES.map((s) => s.id)
    expect(new Set(surfaceIds).size, "Duplicate id in PUBLIC_SURFACES").toBe(
      surfaceIds.length
    )
    const fileIds = OPEN_DATA_FILES.map((f) => f.id)
    expect(new Set(fileIds).size, "Duplicate id in OPEN_DATA_FILES").toBe(
      fileIds.length
    )
  })

  it("requires a docs summary and note for every MCP tool", () => {
    const missingSummaries = MCP_TOOL_NAMES.filter(
      (name) => !toolSummaries[name]?.trim()
    )
    expect(
      missingSummaries,
      `MCP tool(s) missing a summary in toolSummaries (src/lib/developers/mcp-docs.ts): ${missingSummaries.join(", ")}`
    ).toEqual([])

    const missingNotes = MCP_TOOL_NAMES.filter(
      (name) => !mcpToolNotes[name]?.ask || !mcpToolNotes[name]?.returns
    )
    expect(
      missingNotes,
      `MCP tool(s) missing an entry in mcpToolNotes (src/lib/developers/mcp-docs.ts): ${missingNotes.join(", ")}`
    ).toEqual([])
  })
})

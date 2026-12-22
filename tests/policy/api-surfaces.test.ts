import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { toolSummaries } from "@/lib/developers/mcp-docs"
import {
  INTERNAL_API_ROUTES,
  INTERNAL_DATA_FILES,
  OPEN_DATA_FILES,
  PUBLIC_SURFACES
} from "@/lib/developers/surfaces"
import { MCP_TOOL_NAMES } from "@/lib/mcp/tools"
import { buildOpenApi } from "@/lib/openapi"

const ROOT = process.cwd()
const API_DIR = path.join(ROOT, "src/astro/pages/api")
const STATIC_DATA_SCRIPT = path.join(ROOT, "scripts/build-static-data.mts")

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

/**
 * Top-level files/folders emitted under public/data/api/ by
 * scripts/build-static-data.mts, extracted from its source so the test never
 * depends on a prior build.
 */
function publishedStaticDataTargets(): string[] {
  const source = readFileSync(STATIC_DATA_SCRIPT, "utf8")
  const targets = new Set<string>()
  for (const match of source.matchAll(
    /path\.join\(\s*PUBLIC_DATA\s*,\s*["']([^"']+)["']/g
  )) {
    targets.add(match[1])
  }
  return [...targets].sort()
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

  it("accounts for every dataset published by scripts/build-static-data.mts", () => {
    const emitted = publishedStaticDataTargets()
    const publicTargets = new Set<string>(
      OPEN_DATA_FILES.map(
        (f) => f.path.replace(/^\/data\/api\//, "").split("/")[0]
      )
    )
    const internalTargets = new Set(Object.keys(INTERNAL_DATA_FILES))

    const overlap = [...publicTargets].filter((t) => internalTargets.has(t))
    expect(
      overlap,
      `Dataset(s) listed in both OPEN_DATA_FILES and INTERNAL_DATA_FILES: ${overlap.join(", ")}`
    ).toEqual([])

    const unregistered = emitted.filter(
      (t) => !publicTargets.has(t) && !internalTargets.has(t)
    )
    expect(
      unregistered,
      `Unregistered dataset(s) written to public/data/api/ in scripts/build-static-data.mts: ${unregistered.join(", ")}. Add each to OPEN_DATA_FILES or INTERNAL_DATA_FILES in src/lib/developers/surfaces.ts.`
    ).toEqual([])

    const emittedSet = new Set(emitted)
    const stale = [...publicTargets, ...internalTargets].filter(
      (t) => !emittedSet.has(t)
    )
    expect(
      stale,
      `Stale dataset entry in src/lib/developers/surfaces.ts (not emitted by scripts/build-static-data.mts): ${stale.join(", ")}`
    ).toEqual([])
  })

  it("stays in two-way sync with OpenAPI /api/* and /data/api/* paths", () => {
    const registeredPaths = new Set<string>([
      ...PUBLIC_SURFACES.flatMap((s) => (s.kind === "rest" ? [s.path] : [])),
      ...OPEN_DATA_FILES.map((f) => f.openApiPath)
    ])
    const openApiSet = new Set(openApiApiAndDataPaths)

    const missingFromOpenApi = [...registeredPaths].filter(
      (p) => !openApiSet.has(p)
    )
    expect(
      missingFromOpenApi,
      `Registered surface/data path(s) missing from src/lib/openapi.ts: ${missingFromOpenApi.join(", ")}. Add the operation to buildOpenApi() or update src/lib/developers/surfaces.ts.`
    ).toEqual([])

    const missingFromRegistry = openApiApiAndDataPaths.filter(
      (p) => !registeredPaths.has(p)
    )
    expect(
      missingFromRegistry,
      `OpenAPI path(s) missing from src/lib/developers/surfaces.ts: ${missingFromRegistry.join(", ")}. Add an entry to PUBLIC_SURFACES or OPEN_DATA_FILES.`
    ).toEqual([])
  })

  it("uses valid OpenAPI tags and unique identifiers", () => {
    const validTags = new Set(spec.tags.map((t) => t.name))

    for (const surface of PUBLIC_SURFACES) {
      if (surface.openApiGroup) {
        expect(
          validTags.has(surface.openApiGroup),
          `Surface "${surface.id}" references unknown OpenAPI tag "${surface.openApiGroup}".`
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

  it("requires non-empty docs summaries for every MCP tool", () => {
    const emptySummaries = MCP_TOOL_NAMES.filter(
      (name) => !toolSummaries[name].trim()
    )
    expect(
      emptySummaries,
      `MCP tool(s) with an empty summary in toolSummaries (src/lib/developers/mcp-docs.ts): ${emptySummaries.join(", ")}`
    ).toEqual([])
  })
})

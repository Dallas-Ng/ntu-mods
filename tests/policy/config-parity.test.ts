import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import {
  MCP_RATE_LIMIT_PER_MIN,
  MODULE_API_RATE_LIMIT_PER_MIN
} from "@/lib/mcp/limits"
import { MCP_TOOLS } from "@/lib/mcp/tools"
import { buildOpenApi } from "@/lib/openapi"
import { NTU_VACANCY_HOURS } from "@/lib/vacancy/schedule"

const ROOT = path.resolve(__dirname, "../..")
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8")

// Strip // and /* */ comments without touching strings such as URLs.
function stripJsonComments(source: string): string {
  let out = ""
  let inString = false
  let escaped = false
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (inString) {
      out += ch
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") i++
      if (i < source.length) out += "\n"
      continue
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/"))
        i++
      i += 1
      continue
    }
    out += ch
  }
  return out
}

type Binding = { binding: string; migrations_dir?: string }

type WranglerConfig = {
  workers_dev?: boolean
  preview_urls?: boolean
  cache?: { enabled?: boolean }
  compatibility_flags?: string[]
  analytics_engine_datasets?: Binding[]
  services?: Binding[]
  d1_databases?: Binding[]
  triggers?: { crons?: string[] }
  ratelimits?: { name: string; simple?: { limit: number } }[]
  previews?: {
    analytics_engine_datasets?: unknown
    services?: unknown
    d1_databases?: Binding[]
  }
}

const wrangler = JSON.parse(
  stripJsonComments(read("wrangler.jsonc"))
) as WranglerConfig

const bindingNames = (list?: Binding[]) =>
  (list ?? []).map((entry) => entry.binding)

describe("config parity", () => {
  it("keeps remoteBindings off in astro dev", () => {
    // Without comment lines, which mention the setting too.
    const config = read("astro.config.mjs").replace(/^\s*\/\/.*$/gm, "")
    expect(
      /\bremoteBindings\s*:\s*false\b/.test(config),
      "astro.config.mjs must keep remoteBindings: false — remote dev binds through wrangler's preview URL, which Cloudflare Access bounces in a redirect loop ('Too many redirects. http://d1/query'). Seed local D1 with `pnpm db:seed-local` instead."
    ).toBe(true)
  })

  it("keeps wrangler rate limits in step with shared constants", () => {
    const limits = new Map(
      (wrangler.ratelimits ?? []).map((entry) => [
        entry.name,
        entry.simple?.limit
      ])
    )
    expect(limits.get("MCP_LIMITER")).toBe(MCP_RATE_LIMIT_PER_MIN)
    expect(limits.get("MODULE_API_LIMITER")).toBe(MODULE_API_RATE_LIMIT_PER_MIN)
  })

  it("keeps production-only deploy flags", () => {
    expect(wrangler.workers_dev).toBe(false)
    expect(wrangler.preview_urls).toBe(true)
    expect(wrangler.cache?.enabled).toBe(true)
    expect(wrangler.compatibility_flags).toContain("disable_nodejs_process_v2")
  })

  it("keeps analytics and archive bindings out of previews", () => {
    expect(bindingNames(wrangler.analytics_engine_datasets)).toContain(
      "API_METRICS"
    )
    expect(wrangler.previews?.analytics_engine_datasets).toBeUndefined()
    expect(bindingNames(wrangler.services)).toContain("ARCHIVE")
    expect(wrangler.previews?.services).toBeUndefined()
  })

  it("declares the D1 binding and migrations for production and previews", () => {
    const production = (wrangler.d1_databases ?? []).find(
      (db) => db.binding === "DB"
    )
    expect(production?.migrations_dir).toBe("db/migrations")
    expect(
      (wrangler.previews?.d1_databases ?? []).some((db) => db.binding === "DB")
    ).toBe(true)
  })

  it("runs the vacancy cron during NTU vacancy opening hours in UTC", () => {
    const cron = wrangler.triggers?.crons?.[0] ?? ""
    const match = /^\*\s+(\d+)-(\d+)\s+\*\s+\*\s+\*$/.exec(cron)
    expect(match, `unexpected vacancy cron: ${cron}`).not.toBeNull()
    const [, start, end] = match!
    expect(Number(start)).toBe(NTU_VACANCY_HOURS.open - 8)
    expect(Number(end)).toBe(NTU_VACANCY_HOURS.close - 1 - 8)
  })

  it("keeps the agent skill's tool names and URLs real", () => {
    const skill = read(
      "public/.well-known/agent-skills/ntu-module-lookup/SKILL.md"
    )
    const toolNames = new Set<string>(MCP_TOOLS.map((tool) => tool.name))
    const referenced = new Set<string>()
    for (const span of [...skill.matchAll(/`([^`\n]+)`/g)].map(
      (match) => match[1]
    )) {
      for (const match of span.matchAll(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g)) {
        referenced.add(match[0])
      }
    }
    expect(referenced.size).toBeGreaterThan(0)
    for (const name of referenced) {
      expect(
        toolNames.has(name),
        `SKILL.md references unknown MCP tool: ${name}`
      ).toBe(true)
    }

    const spec = buildOpenApi({
      indexSemester: "2026_2",
      examSemester: "2026_2"
    })
    const paths = new Set(Object.keys(spec.paths))
    const urls = [
      ...skill.matchAll(/https:\/\/ntumods\.com\/(?:api|data\/api)\/[^\s)`]+/g)
    ].map((match) => match[0])
    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) {
      const pathname = decodeURIComponent(
        url.replace("https://ntumods.com", "")
      )
      expect(
        paths.has(pathname),
        `SKILL.md references undocumented API path: ${pathname}`
      ).toBe(true)
    }
  })

  it("keeps manual data and font steps out of the build script", () => {
    const pkg = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>
    }
    expect(pkg.scripts?.build ?? "").not.toMatch(/subset-fonts\.py|db:pull/)
  })

  it("keeps the scripts the Cloudflare dashboard calls", () => {
    const { scripts = {} } = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>
    }
    // The checks need wrangler installed, and should fail before the long build.
    expect(scripts["build:production"]).toMatch(
      /^pnpm install --prod .* && node scripts\/deploy-checks\.mjs && pnpm build$/
    )
    expect(scripts["deploy:preview"]).toMatch(/^npx wrangler preview /)
    expect(Object.keys(scripts)).toEqual(
      expect.arrayContaining([
        "build",
        "deploy",
        "build:archive",
        "deploy:archive"
      ])
    )
  })

  it("gates dev startup and manual reseeding on the local-D1 guard", () => {
    const { scripts = {} } = JSON.parse(read("package.json")) as {
      scripts?: Record<string, string>
    }
    // scripts/db/ensure-local.mjs seeds, adopts or migrates the local D1 that
    // astro dev reads; dropping it from either script brings back the
    // "no such table: offerings" first-run failure and the unmarked reseed.
    expect(scripts.dev).toMatch(
      /^pnpm data && node scripts\/db\/ensure-local\.mjs && astro dev /
    )
    expect(scripts["db:seed-local"]).toBe(
      "node scripts/db/ensure-local.mjs --reseed"
    )
  })

  it("keeps build and deploy tools in dependencies", () => {
    const { dependencies = {} } = JSON.parse(read("package.json")) as {
      dependencies?: Record<string, string>
    }
    const configImports = [
      ...read("astro.config.mjs").matchAll(
        /^import .* from "((?:@[^/"]+\/)?[^./"][^/"]*)/gm
      )
    ]
      .map((match) => match[1])
      .filter((name) => !name.startsWith("node:"))
    expect(configImports).toContain("astro")

    const missing = [
      ...new Set([
        ...configImports,
        "@posthog/cli",
        "@resvg/resvg-wasm",
        "satori",
        "tailwindcss",
        "tsx",
        "wrangler"
      ])
    ].filter((name) => !(name in dependencies))
    expect(
      missing,
      "Production Workers Builds runs `pnpm install --prod`, so these must be in dependencies, not devDependencies"
    ).toEqual([])
  })
})

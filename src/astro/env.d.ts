/// <reference types="astro/client" />

// Added by the inline integration in astro.config.mjs; see
// src/astro/lib/interaction-directive.ts.
declare namespace Astro {
  interface ClientDirectives {
    "client:interaction": boolean
  }
}

// Deliberately minimal and hand-written rather than pulling in
// @cloudflare/workers-types — that package redeclares global Response/fetch/
// Request, which collides with the "dom" lib the client React code relies on
// through this same tsconfig.json.
// Only the surface actually used is declared. Bind parameters are `unknown`
// rather than a D1 value union because every call site passes strings.
interface D1Result<T> {
  results?: T[]
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement
  first<T>(): Promise<T | null>
  all<T>(): Promise<D1Result<T>>
  run(): Promise<{ meta: { changes: number } }>
}

interface D1Database {
  prepare(query: string): D1PreparedStatement
  batch(statements: D1PreparedStatement[]): Promise<D1Result<unknown>[]>
}

interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

// Workers Analytics Engine; only writeDataPoint is used (src/lib/server/metrics.ts).
interface AnalyticsEngineDataPoint {
  indexes?: string[]
  blobs?: (string | null)[]
  doubles?: number[]
}

interface AnalyticsEngineDataset {
  writeDataPoint(point?: AnalyticsEngineDataPoint): void
}

interface WorkerEnv {
  ASSETS: {
    fetch(input: string | URL | Request): Promise<Response>
  }
  // Source of truth for module data. Optional because it is absent in local
  // dev runs that have no remote binding configured.
  DB?: D1Database
  RESEND_KEY?: string
  // Workers Rate Limiting bindings; absent in local dev.
  MODULE_API_LIMITER?: RateLimiter
  FEEDBACK_LIMITER?: RateLimiter
  VIEWS_LIMITER?: RateLimiter
  WALK_LIMITER?: RateLimiter
  MCP_LIMITER?: RateLimiter
  VACANCY_HISTORY_LIMITER?: RateLimiter
  ADMIN_LOGIN_LIMITER?: RateLimiter
  // Password and session HMAC secret for /cmd. Admin is disabled when either
  // is unset, or in production when the password is under 16 characters.
  ADMIN_PASSWORD?: string
  ADMIN_SESSION_SECRET?: string
  // Fine-grained read-only GitHub token (PAT) for /cmd's workflow and pull
  // request reads; without it requests are anonymous (60 an hour).
  GITHUB_READ_TOKEN?: string
  // Any value turns /mcp off (503). A secret, so deploys keep it.
  MCP_DISABLED?: string
  // Any value stops the vacancy sweep (docs/vacancies.md). A secret, like
  // MCP_DISABLED, so deploys keep it.
  VACANCY_SWEEP_DISABLED?: string
  PUBLIC_POSTHOG_TOKEN?: string
  // API and MCP usage counts (docs/metrics.md). Absent
  // in local dev and previews, where writes are skipped.
  API_METRICS?: AnalyticsEngineDataset
  // Any value stops metric writes, like MCP_DISABLED.
  API_METRICS_DISABLED?: string
  // Service binding to the ntu-mods-archive worker. Absent in previews and
  // local dev, in which case requests fall through to Astro/D1.
  ARCHIVE?: {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
  }
}

// The Workers edge cache; lib.dom's CacheStorage has no `default`.
interface CacheStorage {
  readonly default: Cache
}

declare module "cloudflare:workers" {
  export const env: WorkerEnv
  export function waitUntil(promise: Promise<unknown>): void
}

interface ImportMetaEnv {
  readonly PUBLIC_POSTHOG_TOKEN: string
  /** Hash of public/data/api at build time; see astro.config.mjs. */
  readonly PUBLIC_DATA_VERSION?: string
  /** True only while `astro build` prerenders pages; see astro.config.mjs. */
  readonly PRERENDERING: boolean
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

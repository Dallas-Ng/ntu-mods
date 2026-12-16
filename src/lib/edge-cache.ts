/**
 * Cache-Control for D1-rendered responses: module pages that fall back to
 * 404.astro, module Markdown, /api/modules/:code and MCP lookups. Workers Cache
 * is on (wrangler.jsonc), so the edge honours it. A cold render costs 1-6s, so
 * keep the edge copy for a day and serve it stale while a fresh one is fetched.
 * Deploys purge the Cloudflare cache when course data changes (see
 * scripts/deploy.mjs), so this lifetime is only a safety cap.
 */
export const ON_DEMAND_BROWSER_MAX_AGE_SECONDS = 3600
export const ON_DEMAND_EDGE_MAX_AGE_SECONDS = 86400
export const ON_DEMAND_SWR_SECONDS = 2592000

export const ON_DEMAND_CACHE_CONTROL = `public, max-age=${ON_DEMAND_BROWSER_MAX_AGE_SECONDS}, s-maxage=${ON_DEMAND_EDGE_MAX_AGE_SECONDS}, stale-while-revalidate=${ON_DEMAND_SWR_SECONDS}`

/** Human-readable lifetimes matching the Cache-Control above. */
export const ON_DEMAND_CACHE_COPY = {
  browser: "an hour",
  edge: "a day",
  stale: "up to 30 days"
} as const

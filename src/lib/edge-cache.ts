/**
 * Cache-Control for D1-rendered responses: module pages that fall back to
 * 404.astro, module Markdown, /api/modules/:code and MCP lookups. Workers Cache
 * is on (wrangler.jsonc), so the edge honours it. A cold render costs 1-6s, so
 * keep the edge copy for a day and serve it stale while a fresh one is fetched.
 * Deploys purge the Cloudflare cache when course data changes (see
 * scripts/deploy.mjs), so this lifetime is only a safety cap.
 */
export const ON_DEMAND_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=2592000"

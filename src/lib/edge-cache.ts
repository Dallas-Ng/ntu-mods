/**
 * Cache-Control for on-demand (D1-rendered) module pages. A cold render costs
 * 1-6s, so keep the edge copy for a day and serve it stale while a fresh one is
 * fetched. Deploys purge the Cloudflare cache when course data changes (see
 * scripts/deploy.mjs), so this lifetime is only a safety cap.
 */
export const ON_DEMAND_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=2592000"

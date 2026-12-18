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

/** The edge copy of the vacancy feed is refreshed at most once a minute. */
export const VACANCY_CACHE_MAX_AGE_SECONDS = 60
export const VACANCY_CACHE_CONTROL = `public, max-age=${VACANCY_CACHE_MAX_AGE_SECONDS}, s-maxage=${VACANCY_CACHE_MAX_AGE_SECONDS}`

const formatCacheDuration = (seconds: number): string => {
  if (seconds % 86400 === 0) {
    const days = seconds / 86400
    return days === 1 ? "a day" : `${days} days`
  }
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600
    return hours === 1 ? "an hour" : `${hours} hours`
  }
  const minutes = Math.round(seconds / 60)
  return minutes === 1 ? "a minute" : `${minutes} minutes`
}

/** Human-readable lifetimes derived from the Cache-Control seconds above. */
export const ON_DEMAND_CACHE_COPY = {
  browser: formatCacheDuration(ON_DEMAND_BROWSER_MAX_AGE_SECONDS),
  edge: formatCacheDuration(ON_DEMAND_EDGE_MAX_AGE_SECONDS),
  stale: `up to ${formatCacheDuration(ON_DEMAND_SWR_SECONDS)}`
} as const

export const VACANCY_CACHE_COPY = formatCacheDuration(
  VACANCY_CACHE_MAX_AGE_SECONDS
)

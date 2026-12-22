// Shared limits for the MCP server and developer docs. Pure constants only:
// no Cloudflare runtime or dataset imports, so routes, docs and tests can
// import them without pulling data bundles into cold starts.

export const MODULE_CODE = /^[A-Z0-9]{2,12}$/
export const MAX_QUERY_LENGTH = 100

export const MAX_BODY_BYTES = 16 * 1024
export const MAX_BODY_KB = MAX_BODY_BYTES / 1024

export const MCP_DISABLED_RETRY_AFTER = 3600

export const MCP_SEARCH_DEFAULT_LIMIT = 25
export const MCP_SEARCH_MAX_LIMIT = 100
export const MCP_EXAMS_DEFAULT_LIMIT = 50
export const MCP_EXAMS_MAX_LIMIT = 200
export const MCP_PROGRAMME_AU_DEFAULT_LIMIT = 10
export const MCP_PROGRAMME_AU_MAX_LIMIT = 25
/** GET /api/programme-au, which can return longer lists than the AI tool. */
export const PROGRAMME_AU_API_DEFAULT_LIMIT = 25
export const PROGRAMME_AU_API_MAX_LIMIT = 100
export const MAX_PROGRAMME_ID_LENGTH = 200

/** Mirrors MCP_LIMITER in wrangler.jsonc. */
export const MCP_RATE_LIMIT_PER_MIN = 3000

/** Mirrors MODULE_API_LIMITER in wrangler.jsonc. */
export const MODULE_API_RATE_LIMIT_PER_MIN = 60

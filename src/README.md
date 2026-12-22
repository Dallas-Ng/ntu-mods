# src

Part of [NTUMods](../README.md). System overview: [docs/architecture.md](../docs/architecture.md). Course data and database: [db/README.md](../db/README.md). Deployment: [docs/deployment.md](../docs/deployment.md).

Site code lives under `src/`. Astro's special directories live in `src/astro/` (via `srcDir` in [`astro.config.mjs`](../astro.config.mjs)); shared code is imported through the `@/*` alias.

## Design

Shared components, type, colour, borders, icons, hover, dialogs and copy rules: [docs/design.md](../docs/design.md). Read it before changing anything visible.

## Rendering model

Cloudflare Workers has no filesystem, so routes prerender at build time except a small on-demand set that reads D1 through [`lib/server/edge/*`](lib/server/edge/). On-demand routes must never import `lib/server/db/repo.ts` or `json-source.ts`: both use `node:fs`, unavailable in Workers. `.oxlintrc.json` enforces this boundary by restricting `node:fs`, `db/repo` and `json-source` imports.

On-demand routes include `/cmd`, the owner-only dashboard with sign-in and sign-out posted to the same route, the `/api/*` routes, `/mcp` and the module markdown paths.

## Adding a public API or dataset

Public REST endpoints, open-data file families and the MCP server are registered in [`lib/developers/surfaces.ts`](lib/developers/surfaces.ts) (`PUBLIC_SURFACES`, `OPEN_DATA_FILES`, `INTERNAL_API_ROUTES`, and `INTERNAL_DATA_FILES`). Developer docs pages (`/developers/api`, `/developers/api/files`, `/developers/status`, `/developers/freshness`), `ai-catalog.json`, `llms.md` and the Markdown build read from it.

To add a route under `src/astro/pages/api/`:

1. Add an entry to `PUBLIC_SURFACES` (or `INTERNAL_API_ROUTES` if it is first-party only). Every key is required; pass `null` to deliberately opt out of a page.
2. Add the OpenAPI operation in [`lib/openapi.ts`](lib/openapi.ts) (schemas, parameters and responses stay there).
3. Run `pnpm exec tsc --noEmit` and `pnpm vitest run tests/policy/api-surfaces.test.ts`: the types and policy test will name any remaining live stats (`freshness.astro`), downloads (`files.astro`), AI catalogue resolvers (`ai-catalog.ts`) or MCP docs entries (`mcp-docs.ts`) you still need to fill in.

## Analytics

PostHog goes through the `/ingest` proxy. Every custom event goes through `track()` in [`lib/analytics.ts`](lib/analytics.ts), which only accepts names listed in [`lib/analytics-events.ts`](lib/analytics-events.ts). To add an event, add its name to that list, then call `track("name", { ...props })`. No personal data in properties. Caught errors go through `reportError(feature, error)`.

Consent ([`lib/consent.ts`](lib/consent.ts)): browser analytics need an explicit Accept, except in Singapore, where they run by default until the visitor opts out in Cookie settings. The country comes from `/api/consent-region` (edge header, cached per session); unknown or failed lookups ask for consent. The allowlist is in [`lib/consent-region.ts`](lib/consent-region.ts).

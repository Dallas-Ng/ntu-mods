# Deployment

Only the settings that live outside this repository. Everything else is in `wrangler.jsonc`, `scripts/deploy.mjs` and `.github/workflows/`.

## Workers Builds (dashboard: `ntu-mods`, Settings, Builds)

- Production: build `pnpm install --prod --frozen-lockfile && pnpm build`, deploy `pnpm run deploy`.
- Previews: build `pnpm build`, preview `npx wrangler preview --config dist/server/wrangler.json`.
- Variables on both: `CLOUDFLARE_ACCOUNT_ID`, `PUBLIC_POSTHOG_TOKEN`. Production only: `SKIP_DEPENDENCY_INSTALL=1`, `POSTHOG_CLI_API_KEY`, `POSTHOG_CLI_PROJECT_ID`, `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_PURGE_TOKEN`.
- Previews do not inherit production secrets. Add them with `npx wrangler preview base-config secret put <NAME>`.
- Keep Cloudflare Access on for Preview URLs; it is what keeps them private.
- Workers Paid is required: the build emits about 69k files.

## Cloudflare zone

- AI agents or crawlers blocked? The cause is bot handling, not `robots.txt`. Keep Bot Fight Mode and "Block AI bots" off, with no WAF rule challenging `cf.client.bot`.
- `Accept: text/markdown` on a page URL is served by two URL Rewrite Rules (`/` to `/index.md`, other pages to `<path>.md`) plus a `Vary: Accept` response header rule. When adding a page with no `.md` file, or a redirect, exclude its path in the second rule.

## Public logs

GitHub Actions logs are public. Keep Cloudflare values in environment secrets and pipe output that can print infrastructure IDs through `sed -E -f scripts/ci/redact-log.sed`.

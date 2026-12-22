# Deployment

Only the settings that live outside this repository. Everything else is in `package.json`, `wrangler.jsonc`, `archive/wrangler.jsonc`, `scripts/deploy.mjs` and `.github/workflows/`.

## Workers Builds (dashboard: `ntu-mods`, Settings, Builds)

- Production: build `node --run build:production` (`pnpm` would install dev dependencies first), deploy `pnpm run deploy`.
- Previews: build `pnpm build`, preview `pnpm deploy:preview`.
- Variables: listed in, and checked by, `scripts/deploy-checks.mjs`. Previews need only the required ones.
- Previews do not inherit production secrets. Add them with `npx wrangler preview base-config secret put <NAME>`.
- Keep Cloudflare Access on for Preview URLs; it is what keeps them private.
- Workers Paid is required: the build emits about 69k files.

## Cloudflare zone

- AI agents or crawlers blocked? The cause is bot handling, not `robots.txt`. Keep Bot Fight Mode and "Block AI bots" off, with no WAF rule challenging `cf.client.bot`.
- `Accept: text/markdown` on a page URL is served by two URL Rewrite Rules (`/` to `/index.md`, other pages to `<path>.md`) plus a `Vary: Accept` response header rule. When adding a page with no `.md` file, or a redirect, exclude its path in the second rule.

## Public logs

GitHub Actions logs are public. Keep Cloudflare values in environment secrets and pipe output that can print infrastructure IDs through `sed -E -f scripts/ci/redact-log.sed`.

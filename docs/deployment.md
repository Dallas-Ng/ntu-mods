# Deployment

Part of [NTUMods](../README.md). System overview: [architecture.md](architecture.md). The routes that need D1 at runtime are described in [src/README.md](../src/README.md#rendering-model); seeding and verifying data is in [db/README.md](../db/README.md).

The site runs on Cloudflare Workers. The root [`wrangler.jsonc`](../wrangler.jsonc) is deliberately assets-only: `@astrojs/cloudflare` emits the real, self-contained worker config after a successful build, and the production deploy command uses it.

```bash
pnpm run deploy
```

```mermaid
flowchart LR
    PUSH[Push] --> WB[Workers Builds<br/>install + pnpm build]
    WB -- main --> PROD["pnpm run deploy<br/>(production)"]
    WB -- other branch --> PREV["wrangler preview<br/>(Access-protected)"]
```

## Build settings

Production skips the automatic dependency install with the build variable `SKIP_DEPENDENCY_INSTALL=1`, then runs `pnpm install --prod --frozen-lockfile && pnpm build`. This installs only production dependencies in one pass. Workers Builds caches the pnpm store; keep build tools (`astro`, `tailwindcss`, `tsx`, `wrangler`, `@posthog/cli`) in `dependencies`. Previews still use the automatic full install and `pnpm build`.

These settings live in the dashboard (Workers & Pages, then `ntu-mods`, Settings, Builds), not in the repository:

| Setting         | Production                                            | Previews                                                  |
| --------------- | ----------------------------------------------------- | --------------------------------------------------------- |
| Build command   | `pnpm install --prod --frozen-lockfile && pnpm build` | `pnpm build`                                              |
| Deploy command  | `pnpm run deploy`                                     | n/a                                                       |
| Preview command | n/a                                                   | `npx wrangler preview --config dist/server/wrangler.json` |

Build variables on both: `CLOUDFLARE_ACCOUNT_ID` and `PUBLIC_POSTHOG_TOKEN`. Production also sets `SKIP_DEPENDENCY_INSTALL=1`, `POSTHOG_CLI_API_KEY` (a personal API key with the error tracking write and organization read scopes) and `POSTHOG_CLI_PROJECT_ID`, so error stack traces in PostHog point at real source lines ([`scripts/upload-sourcemaps.mjs`](../scripts/upload-sourcemaps.mjs)). The script skips the upload on preview builds (`WORKERS_CI_BRANCH` other than `main`) even if those variables are set, and only deletes the maps.

Every module page is prerendered: about 69k files, so Workers Paid is required ([architecture.md](architecture.md#build)). A preview takes about 4 to 6 minutes from push to deployed. Wrangler uploads only changed files, but a CSS or shared-script change touches every page, and then all ~4.4 GB is uploaded again.

## Preview deployments

Pushes to non-production branches get a preview through Cloudflare [Worker Previews](https://developers.cloudflare.com/workers/previews/) and Workers Builds ([build branches](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/#configure-preview-builds)). Set it up in the dashboard under Settings, Builds:

1. **Branch control:** set the production branch to `main` and tick **Enable Preview Builds**.
2. **Preview command:** use `npx wrangler preview --config dist/server/wrangler.json`, because this Worker deploys from the adapter-generated config. Any custom command must still invoke `npx wrangler preview`.
3. **Worker Previews switch:** if the Worker was connected before Worker Previews existed, complete the one-time **Set up Worker Previews** switch in the Builds settings banner. It is irreversible.
4. **Bindings and secrets:** previews do not inherit production settings. The `DB` D1 binding (the production database, which previews only read) is declared in the `previews` block of `wrangler.jsonc`, so nothing is needed in the dashboard for it. Secrets are not in config. To get the feedback form and PostHog on previews, add `RESEND_KEY` and `PUBLIC_POSTHOG_TOKEN` through the preview settings or `npx wrangler preview base-config secret put <NAME>`.
5. **Access control:** previews are served on `*.ntumods.com`, which, unlike `workers.dev` previews, gets no automatic `X-Robots-Tag: noindex`. Protect them with Cloudflare Access instead: Settings, Domains & Routes, then **Enable Cloudflare Access** on Preview URLs (previews only, not production).

IndexNow runs only from the production deploy command. Set the production deploy
command in the Cloudflare dashboard to `pnpm run deploy`. The first deployment
publishes a baseline without sending a batch. Later deployments compare against
the live baseline and submit new URLs, changed module and article content, and
sitemap removals that now redirect or return 404 or 410. Keep the preview command
as shown above.

## Archive worker

Historical course offerings and older hashed `/_astro/*` assets are served by a separate `ntu-mods-archive` Worker, bound to `ntu-mods` in production through the `ARCHIVE` service binding in `wrangler.jsonc`. Deploy it once before the first production deploy of `ntu-mods` that references the binding:

```bash
pnpm build:archive && pnpm deploy:archive
```

Previews do not declare the binding, so they fall back to Astro/D1. Occasionally refresh the archive from a Workers Builds project for `ntu-mods-archive` with watch paths limited to the files it serves, so rebuilds only run when its content changes.

## Secrets

Set these as Worker secrets (not in `.env`); they are read through `locals.runtime.env`.

| Name                   | Used by                                         |
| ---------------------- | ----------------------------------------------- |
| `RESEND_KEY`           | `/api/feedback`, which sends the feedback email |
| `PUBLIC_POSTHOG_TOKEN` | PostHog, client and server-side capture         |

## Vacancy sweep

A cron trigger (`* * * * *` in `wrangler.jsonc`) reads NTU's vacancy page in slices; see [vacancies.md](vacancies.md). Its tables come from `db/migrations/0005_vacancies.sql`, which must be applied to production before the first run that should store data:

```bash
npx wrangler d1 migrations apply DB --remote
```

Until then each run logs an error and `/api/vacancies` returns an empty feed, so the order is not critical. Preview deployments do not run cron triggers. Kill switch: the `VACANCY_SWEEP_DISABLED` secret, set and removed like `MCP_DISABLED` below.

## MCP server

`/mcp` is public and needs no secret to run. It adds one rate limit binding, `MCP_LIMITER` (3000 a minute per IP, a flood ceiling rather than a per-user limit), declared in `wrangler.jsonc`. Previews do not inherit it, so previews are not limited. Design and limits: [mcp.md](mcp.md).

**Kill switch.** Set the optional `MCP_DISABLED` secret to any value and `/mcp` answers 503 on the next request. It is a secret, so deploys keep it, and it works on the free plan with no build.

```bash
npx wrangler secret put MCP_DISABLED --name ntu-mods
```

Enter `1` when asked. Or use the dashboard: Workers & Pages, `ntu-mods`, Settings, Variables and Secrets, add a secret named `MCP_DISABLED`. To turn the server back on, remove it:

```bash
npx wrangler secret delete MCP_DISABLED --name ntu-mods
```

**Billing alerts.** Set up Cloudflare notifications for Workers usage and a usage-based billing threshold in the dashboard. A flood costs requests and log events rather than D1 work, and there is no spend cap.

A WAF rate rule is optional and no better than `MCP_LIMITER`: it counts per IP per data center, so it is the same kind of limit, applied before the worker runs.

## Agent and crawler access

`robots.txt` allows every crawler and the pages need no JavaScript, so the only thing that can keep AI agents out is Cloudflare's bot handling, which lives in the dashboard, not this repository. An external audit (December 2026) reported challenges for `ChatGPT-User`, `OAI-SearchBot`, `Claude-User` and `PerplexityBot`, while the same user agents got a plain 200 from other networks. That pattern means a challenge triggered by the scanner's IP or bot score, not by the user agent. Check, in the `ntumods.com` zone:

1. **Security, Bots.** Bot Fight Mode challenges any client it scores as automated, including agents a person sent. Turn it off; the per-IP rate limits in `wrangler.jsonc` already cover abuse. With Super Bot Fight Mode, set "Verified bots" to Allow and "Definitely automated" to Allow or Managed Challenge, not Block.
2. **AI Crawl Control** (formerly AI Audit). Leave "Block AI bots" off, and set the crawlers above to Allow. `Content-Signal` already says `ai-train=no`; blocking is not needed to enforce it.
3. **Security, WAF, Custom rules.** No rule should challenge on `cf.client.bot`, a user-agent match or a threat score on `/`, `/*.md`, `/llms.txt`, `/.well-known/*` or `/mcp`.
4. **Security Level** at Medium or lower, with "I'm Under Attack" off.

Verify from outside Cloudflare's network with each agent user agent, and check the Markdown response:

```sh
for ua in ChatGPT-User OAI-SearchBot Claude-User PerplexityBot; do
  curl -s -o /dev/null -w "$ua %{http_code}\n" -A "Mozilla/5.0 (compatible; $ua/1.0)" https://ntumods.com/
done
curl -sS -L -i -H 'Accept: text/markdown' https://ntumods.com/ | head -20
```

Each line should be `200`, and the second command should show `content-type: text/markdown` and `vary: Accept`. A `403` or a `cf-mitigated: challenge` header means a rule above still applies.

## CLI

`packages/cli` is the `ntumods` command-line client, a thin wrapper over `/mcp` with no dependencies. It is not part of the site build and is published to npm by hand:

```bash
cd packages/cli && npm publish --access public
```

Bump `version` in `package.json` and `VERSION` in `src/index.mjs` together first (a test checks they match). Until the first publish, the site does not link to it, so no page tells people to run a command that does not exist yet.

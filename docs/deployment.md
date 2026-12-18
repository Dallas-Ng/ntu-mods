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

## Data publish

`.github/workflows/data-publish.yml` loads production D1 when course data lands on `main` (any change under `src/data/api/metadata`, `indexes` or `exams`), so merging the daily data PR publishes it. It rebuilds the loader's input from the committed JSON, pulls D1, loads each changed semester and scope, runs `pnpm db:verify`, and purges the cache once D1 has the new data. That purge matters because Workers Builds deploys the same commit in parallel, and pages rendered from D1 before the load would otherwise stay cached for up to a day. Each run loads every semester that changed since the last successful publish run, so a failed run, or a queued one GitHub replaced with a newer push, is caught up by the next. Run it by hand (Actions, Data publish, Run workflow) with a semester code to reload one, ticking `force` only when a large row drop is real.

The repository is public, so its Actions logs are too. Keep every Cloudflare value in environment secrets (GitHub masks them in logs), never in workflow files or repository variables, and pipe any tool output that can print infrastructure identifiers through `scripts/ci/redact-log.sed`, as the D1 pull and load steps do. It replaces database, account and zone IDs, emails and signed URLs with placeholders.

One-time setup, in GitHub Settings, Environments: create `production-data`, limit its deployment branches to `main`, and add these environment secrets.

| Secret                   | Notes                                                              |
| ------------------------ | ------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`   | Account > D1 > Edit                                                |
| `CLOUDFLARE_ACCOUNT_ID`  | The account that owns `ntu-mods`                                   |
| `CLOUDFLARE_ZONE_ID`     | Optional, for the purge; same value as the Workers Builds variable |
| `CLOUDFLARE_PURGE_TOKEN` | Optional, Zone > Cache Purge                                       |

`ntu-mods-archive` is connected to Git, so its own Workers Builds project rebuilds from the same push; the workflow does not deploy it.

## Secrets

Set these as Worker secrets (not in `.env`); they are read through `locals.runtime.env`.

| Name                   | Used by                                                                                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RESEND_KEY`           | `/api/feedback`, which sends the feedback email                                                                                                                                                                                             |
| `PUBLIC_POSTHOG_TOKEN` | PostHog, client and server-side capture                                                                                                                                                                                                     |
| `ADMIN_PASSWORD`       | `/cmd`. Admin is off unless both admin secrets are set                                                                                                                                                                                      |
| `ADMIN_SESSION_SECRET` | `/cmd`. Session cookie signing key; generate with `openssl rand -base64 32`                                                                                                                                                                 |
| `GITHUB_READ_TOKEN`    | Optional. `/cmd` reads the data refresh workflow and pull request from GitHub. Without it the reads are anonymous and share GitHub's 60 an hour limit; use a fine-grained token with read-only Actions and Pull requests on this repository |

Local dev reads `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` from `.dev.vars` (gitignored). Rotating `ADMIN_SESSION_SECRET` signs everyone out.

## Vacancy sweep

A cron trigger (`* 1-13 * * *` in `wrangler.jsonc`, 09:00 to 21:59 SGT) reads NTU's vacancy page in slices; see [vacancies.md](vacancies.md). Its tables come from `db/migrations/0005_vacancies.sql`, which must be applied to production before the first run that should store data:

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

## API and MCP metrics

`/mcp`, `/api/modules/:code`, `/api/vacancies` and `/api/vacancy-history` write one point per request to the Workers Analytics Engine dataset `ntu_mods_api_metrics`, through the `API_METRICS` binding in `wrangler.jsonc`. The code is `src/lib/server/metrics.ts`. `writeDataPoint` does no I/O on the response path, and any failure is swallowed, so metrics add no latency and cannot break a response. The dataset is created on the first write; there is nothing to set up.

- **Previews and local dev** have no binding (it is deliberately not in `previews`), so writes are skipped and production counts stay clean.
- **Privacy:** never IPs, cookies, tool arguments, search text, request bodies or module codes, the same rule as `logCall()` in `src/lib/server/mcp/server.ts`. Every blob is a fixed value or a client label cut to 40 characters.
- **Retention:** Analytics Engine keeps data for three months. For longer trends, export the daily query below on a schedule.
- **Edge-cached responses never run the worker**, so `module_api` points count worker runs (edge misses) only. Compare with the zone's cache analytics for the real hit rate. `vacancies` and `vacancy_history` also record whether the worker's own `caches.default` lookup hit.

| Column    | Meaning                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------- |
| `index1`  | Surface: `mcp`, `mcp_http`, `module_api`, `vacancies` or `vacancy_history`                        |
| `blob1`   | Surface again, so it can be grouped on                                                            |
| `blob2`   | `mcp`: tool name. `mcp_http`: JSON-RPC method, or `other`. Else `get_module`, `feed` or `history` |
| `blob3`   | HTTP status (`"200"`, `"429"`, `"503"`), or `ok`, `tool_error` or `error` for `mcp` tool calls    |
| `blob4`   | MCP client name (`clientInfo`), else the `User-Agent` product token (`curl`, `Mozilla`)           |
| `blob5`   | `hit` or `miss` for the vacancy routes, else empty                                                |
| `double1` | Duration in milliseconds, as the worker measured it                                               |
| `double2` | Always `1`, so `SUM(_sample_interval * double2)` counts requests under sampling                   |

`mcp` has one point per finished tool call; `mcp_http` has one per `/mcp` request, including those rejected before any tool runs (405, 413, 415, 429, 503). Do not add the two together.

Query with the [SQL API](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/) and a token with Account, Account Analytics, Read:

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/analytics_engine/sql" \
  --header "Authorization: Bearer $CLOUDFLARE_ANALYTICS_TOKEN" \
  --data "SELECT blob1 AS surface, SUM(_sample_interval * double2) AS requests FROM ntu_mods_api_metrics WHERE timestamp > NOW() - INTERVAL '1' DAY GROUP BY surface"
```

Daily requests by surface:

```sql
SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day,
       blob1 AS surface,
       SUM(_sample_interval * double2) AS requests
FROM ntu_mods_api_metrics
WHERE timestamp > NOW() - INTERVAL '30' DAY
GROUP BY day, surface
ORDER BY day, surface
```

Top MCP tools and clients:

```sql
SELECT blob2 AS tool, blob4 AS client,
       SUM(_sample_interval * double2) AS calls
FROM ntu_mods_api_metrics
WHERE index1 = 'mcp' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY tool, client
ORDER BY calls DESC
LIMIT 25
```

Error and rate-limit rates (HTTP surfaces; for tool errors use `index1 = 'mcp'` and `blob3 != 'ok'`):

```sql
SELECT blob1 AS surface,
       SUM(_sample_interval * double2) AS requests,
       SUM(IF(blob3 = '429', _sample_interval * double2, 0)) AS rate_limited,
       SUM(IF(blob3 IN ('500', '503'), _sample_interval * double2, 0)) AS server_errors
FROM ntu_mods_api_metrics
WHERE index1 != 'mcp' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY surface
```

p95 latency:

```sql
SELECT blob1 AS surface, blob2 AS route,
       quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms,
       SUM(_sample_interval * double2) AS requests
FROM ntu_mods_api_metrics
WHERE timestamp > NOW() - INTERVAL '7' DAY
GROUP BY surface, route
ORDER BY p95_ms DESC
```

Durations come from the worker's clock, which only moves across I/O, so they measure time spent waiting on D1 and the cache, not CPU time.

## Agent and crawler access

`robots.txt` allows all crawlers, so if an audit reports AI agents (`ChatGPT-User`, `Claude-User`, `PerplexityBot`) challenged or blocked, the cause is Cloudflare's bot handling in the dashboard. Turn off Bot Fight Mode (Security, Bots), leave "Block AI bots" off in AI Crawl Control, and make sure no WAF custom rule challenges on `cf.client.bot` or a user agent. Then check that each of these returns `200`:

```sh
curl -s -o /dev/null -w "%{http_code}\n" -A "Claude-User/1.0" https://ntumods.com/
curl -sI -H 'Accept: text/markdown' https://ntumods.com/  # text/markdown, vary: Accept
```

## Cache purge

Before deploying, `scripts/deploy.mjs` writes `dist/client/data-version.json`, a SHA-256 hash of every file under `src/data/api` (`scripts/write-data-version.mjs`), so only production deploys carry it. It then reads the live `https://ntumods.com/data-version.json`; after a successful deploy it calls Cloudflare's purge-everything endpoint only when the live version is missing or differs. Code-only deploys log `data unchanged, cache kept` and leave the cache intact. Edge lifetimes are capped at one day as a safety net.

A second hash, of the built `public/data/api` (minus the reshuffled `random-samples.json`), is computed in `astro.config.mjs`. It is baked into the client bundle as `PUBLIC_DATA_VERSION` and added to the `/data/api/*` rule in `dist/client/_headers`, so every data file is served with `X-Data-Version`. `src/lib/data-cache.ts` re-checks a stored copy once a day instead of every 10 minutes only when the copy's own `X-Data-Version` matches the page's. Old tabs, archive pages and pre-deploy copies carry another version and keep the 10-minute check.

Set these as Workers Builds production build variables (not secrets in the repository):

| Variable                 | Notes                                        |
| ------------------------ | -------------------------------------------- |
| `CLOUDFLARE_ZONE_ID`     | The zone for `ntumods.com`                   |
| `CLOUDFLARE_PURGE_TOKEN` | API token with Zone > Cache Purge permission |

If either variable is missing or the purge call fails, the deploy logs a warning and still succeeds; the stale data expires on the normal edge lifetime instead.

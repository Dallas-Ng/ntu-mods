# Architecture

Part of [NTUMods](../README.md). This page is the big picture; each part links to its detailed doc.

NTUMods is a mostly static Astro site on Cloudflare Workers. Course data is scraped offline, committed as JSON, and baked into prerendered pages at build time. A small number of routes run on demand and read Cloudflare D1.

```mermaid
flowchart TB
    subgraph offline["Offline (maintainer machine)"]
        NTU[NTU portals] --> SCR["scraper/<br/>scrape, convert, check"]
    end

    SCR -- "--upsync" --> API["src/data/api/*.json<br/>(committed to git)"]
    SCR -- "--load" --> D1[(Cloudflare D1)]

    subgraph build["Build (Workers Builds)"]
        API --> DATA["pnpm data<br/>json-source.ts"]
        DATA --> PRE[Prerendered pages]
        DATA --> BULK["public/data/api<br/>bulk JSON"]
    end

    subgraph runtime["Runtime (Cloudflare Workers)"]
        ASSETS[Static assets]
        EDGE["On-demand routes<br/>lib/server/edge"]
    end

    PRE --> ASSETS
    BULK --> ASSETS
    D1 --> EDGE

    BROWSER[Browser] -- "pages, bulk JSON" --> ASSETS
    BROWSER -- "/api/feedback, /api/walk,<br/>/api/vacancies, /mcp, /ingest" --> EDGE
    EDGE --> RESEND[Resend]
    EDGE --> PH[PostHog]
    EDGE --> MM[MazeMap]
```

## Key decisions

- **Data is the source of truth in git.** `src/data/api` is committed, so every deploy is reproducible and reviewable. D1 is a second copy for the routes that run on demand: the MCP server, vacancies, and any module page a build left out.
- **Prerender everything it can.** Workers has no filesystem, so the build runs in plain Node and reads the JSON there. That includes every module and every past offering (about 34k pages, see [Build](#build)). Only `/api/feedback`, `/api/walk`, `/api/vacancies`, `/mcp` and `/ingest/*` run on demand, plus `404.astro`, which renders a module page the build left out (CI builds a sample) from D1.
- **Live-ish data is pulled on a schedule, never per visitor.** Index vacancies come from a cron trigger that reads NTU's public vacancy page in small, evenly spaced slices into D1; `/api/vacancies` only reads D1. NTU's load is set by the schedule, not by traffic. See [vacancies.md](vacancies.md).
- **Two read paths, kept apart.** Build-time code uses `lib/server/db/json-source.ts`; on-demand code uses `lib/server/edge/*` and the `DB` binding. On-demand code must never import the build-time path. See [src/README.md](../src/README.md#rendering-model).
- **The client is mostly local.** The timetable builder fetches the bulk JSON once and works in the browser, with Zustand holding state. Sharing encodes the timetable in the URL.
- **A public MCP server, kept cheap.** `/mcp` has no sign-in, so it cannot tell users apart. Instead every tool reads static files or one cached D1 lookup per module. Design, limits and tests: [mcp.md](mcp.md).
- **Analytics are proxied.** Events go to PostHog through a same-origin `/ingest` proxy; see [src/README.md](../src/README.md#analytics).

## Build

`pnpm build` prerenders about 34,300 pages: 4,400 `/mods/CODE`, 29,800 `/mods/CODE/YEAR/SEMESTER` and the rest of the site, plus a Markdown copy of each. Almost all of it is module pages, so build time is module pages times the cost of one. What keeps that to a few minutes:

- **Every core renders.** `experimental.parallelPrerender` in `astro.config.mjs` runs one prerender worker per core. Pages are independent, so this scales with the machine.
- **Shared work is done once per worker, not once per page.** `getAllArticles` (`src/astro/lib/articles.ts`) and the per-semester metadata (`json-source.ts`) are memoised. A pnpm patch to `@astrojs/react` (`patches/`) stops each React island being rendered twice (Astro's renderer check), and, while `ASTRO_REACT_SSR_CACHE=1` (set by `pnpm build`), reuses the HTML of an island already rendered with the same props and island id. The navbar and footer islands are identical on every page, and rendering them was most of a page's cost.
- **Each page is written once.** The 167 KB Tailwind sheet that Astro inlines is split into critical CSS and a deferred shared sheet as the page is rendered (`src/astro/middleware.ts` → `src/astro/lib/critical-css.ts`), not by a second pass over `dist`. Unsplit, the pages were 8 GB; split, about 4 GB.
- **Module Markdown skips the DOM.** `scripts/build-markdown.mjs` writes module pages' Markdown from the data on worker threads (`scripts/markdown/module-pages.mjs`), reading only each HTML file's `<head>` and JSON-LD. Both paths share the file format in `scripts/markdown/output.mjs`. The other pages still go through the DOM converter.

Measured in December 2026 on a 4-core, 15 GB Linux container. "Before" is the build without these changes; for every page it also needed the route changes that prerender every offering.

| Step                   | Before, current semester only (1,266 pages) | Before, every page (34,314 pages) | After, every page (34,314 pages) |
| ---------------------- | ------------------------------------------: | --------------------------------: | -------------------------------: |
| `pnpm data`            |                                        2.6s |                              2.7s |                             1.9s |
| `astro build`          |                                       45.3s |                            380.5s |                           127.4s |
| Critical CSS split     |                                        9.8s |                            246.8s |               (inside the build) |
| Sourcemaps and sitemap |                                        1.2s |                              2.7s |                             2.9s |
| Markdown               |                                       15.4s |                            301.2s |                            19.4s |
| **Total**              |                                   **74.2s** |                **934s (15m 34s)** |                **152s (2m 32s)** |
| Peak memory            |                                not measured |                            7.3 GB |                           5.4 GB |

On Cloudflare, the first preview build with every page took about 5m 45s from start to deployed: clone, full dependency install, build, and upload of all 69k files (4.4 GB). The build log in the dashboard splits that by phase.

Workers Builds machines have 4 vCPUs on Workers Paid, 2 on Free. The asset count (about 69k files, HTML plus Markdown) needs Workers Paid, whose limit is 100k files per version; Free allows 20k. See [deployment.md](deployment.md#build-settings) for install and deploy time.

The Markdown for past offerings is prebuilt too, on purpose. Only agents and crawlers ask for `.md`, and they tend to fetch every page, so rendering it on request would save files but not work. Each year adds about 2,300 offerings, which is about 4,500 files, so the 100k limit is roughly 7 years away. If it gets close, stop writing `/mods/CODE/YEAR/SEM.md` in `scripts/build-markdown.mjs`. The on-demand route `[semester].md.ts` then serves those pages from D1 again, and the file count drops to about 39k.

`PRERENDER_MODULE_LIMIT=N` builds an evenly spread sample of N codes and N offerings instead (CI uses 60; `src/astro/lib/prerender-sample.ts`). Pages outside the sample are rendered on demand by `404.astro`, so the site still works, just slower on those pages.

## Where to read next

| Topic                                    | Doc                                       |
| ---------------------------------------- | ----------------------------------------- |
| Code layout, rendering model, analytics  | [src/README.md](../src/README.md)         |
| Data flow, D1, `db:*` scripts            | [db/README.md](../db/README.md)           |
| Scraper pipeline, publishing, invariants | [scraper/README.md](../scraper/README.md) |
| Build, previews, secrets                 | [deployment.md](deployment.md)            |
| Index vacancies: sweep, cadence, limits  | [vacancies.md](vacancies.md)              |
| Per-semester tasks                       | [maintenance.md](maintenance.md)          |

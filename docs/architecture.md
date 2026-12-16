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

`pnpm build` prerenders about 34,300 pages (4,400 `/mods/CODE`, 29,800 `/mods/CODE/YEAR/SEMESTER` and the rest of the site), plus a Markdown copy of each. It takes about 2m 30s on 4 cores. Module pages are nearly all of it, so the build is kept fast by keeping one module page cheap:

- **Every core renders.** `experimental.parallelPrerender` in `astro.config.mjs` runs one prerender worker per core.
- **Shared work is done once per worker.** `getAllArticles` (`src/astro/lib/articles.ts`) and the per-semester data (`json-source.ts`) are memoised. A pnpm patch to `@astrojs/react` (`patches/`) renders each React island once, and with `ASTRO_REACT_SSR_CACHE=1` (set by `pnpm build`) reuses the HTML of an island already rendered with the same props, such as the navbar and footer.
- **Each page is written once.** The inlined Tailwind sheet is split into critical CSS and a deferred shared sheet as the page renders (`src/astro/middleware.ts` → `src/astro/lib/critical-css.ts`). `import.meta.env.PRERENDERING` keeps this out of the Worker bundle.
- **Module Markdown skips the DOM.** `scripts/build-markdown.mjs` writes it from the data on worker threads (`scripts/markdown/module-pages.mjs`), reading only each page's `<head>` tags and JSON-LD. Other pages go through the DOM converter. Both share the file format in `scripts/markdown/output.mjs`.

The output is about 69k files, which needs Workers Paid (100k files per version; Free allows 20k). Each year adds about 4,500, so the limit is roughly 7 years away. Past offerings' Markdown is prebuilt on purpose: only agents and crawlers request `.md`, and they fetch every page. If the limit gets close, stop writing `/mods/CODE/YEAR/SEM.md` in `scripts/build-markdown.mjs`; the on-demand route `[semester].md.ts` then serves them from D1, and the count drops to about 39k.

`PRERENDER_MODULE_LIMIT=N` builds an evenly spread sample of N codes and N offerings instead (CI uses 60; `src/astro/lib/prerender-sample.ts`). Pages outside the sample are rendered on demand by `404.astro`.

## Where to read next

| Topic                                    | Doc                                       |
| ---------------------------------------- | ----------------------------------------- |
| Code layout, rendering model, analytics  | [src/README.md](../src/README.md)         |
| Data flow, D1, `db:*` scripts            | [db/README.md](../db/README.md)           |
| Scraper pipeline, publishing, invariants | [scraper/README.md](../scraper/README.md) |
| Build, previews, secrets                 | [deployment.md](deployment.md)            |
| Index vacancies: sweep, cadence, limits  | [vacancies.md](vacancies.md)              |
| Per-semester tasks                       | [maintenance.md](maintenance.md)          |

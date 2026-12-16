# Architecture

Part of [NTUMods](../README.md). This page holds the system ADRs; each part links to its detailed doc.

NTUMods is a mostly static Astro site on Cloudflare Workers. Course data is scraped offline, committed as JSON, and baked into prerendered pages at build time. A small number of routes run on demand and read Cloudflare D1.

## Key decisions

- **Data is the source of truth in git.** `src/data/api` is committed, so every deploy is reproducible and reviewable. D1 is a second copy for the routes that run on demand: the MCP server, vacancies, and any module page a build left out.
- **Prerender everything it can.** Workers has no filesystem, so the build runs in plain Node and reads the JSON there. That includes every module and every past offering (about 34k pages, see [Build](#build)). Only `/api/feedback`, `/api/walk`, `/api/vacancies`, `/mcp` and `/ingest/*` run on demand, plus `404.astro`, which renders a module page the build left out (CI builds a sample) from D1.
- **Live-ish data is pulled on a schedule, never per visitor.** Index vacancies come from a cron trigger that reads NTU's public vacancy page in small, evenly spaced slices into D1; `/api/vacancies` only reads D1. NTU's load is set by the schedule, not by traffic. See [vacancies.md](vacancies.md).
- **Two read paths, kept apart.** Build-time code uses `lib/server/db/json-source.ts`; on-demand code uses `lib/server/edge/*` and the `DB` binding. On-demand code must never import the build-time path; `.oxlintrc.json` bans it. See [src/README.md](../src/README.md#rendering-model).
- **The client is mostly local.** The timetable builder fetches the bulk JSON once and works in the browser, with Zustand holding state. Sharing encodes the timetable in the URL.
- **A public MCP server, kept cheap.** `/mcp` has no sign-in, so it cannot tell users apart. Instead every tool reads static files or one cached D1 lookup per module. Design, limits and tests: [mcp.md](mcp.md).
- **Analytics are proxied.** Events go to PostHog through a same-origin `/ingest` proxy; see [src/README.md](../src/README.md#analytics).

## Build

- Workers Paid is required: the output is about 69k files against the 100k version cap (each year adds about 4,500). If the cap gets close, stop writing `/mods/CODE/YEAR/SEM.md` and serve it from D1 on demand, dropping to about 39k.
- `PRERENDER_MODULE_LIMIT=N` builds an evenly spread sample of N codes and N offerings instead (CI uses 60; `src/astro/lib/prerender-sample.ts`); pages outside the sample render on demand from D1 through `404.astro`.

# Agent instructions

Astro + Cloudflare Workers site for NTU course data. Package manager: **pnpm**.

- **Running `pnpm dev` (including in a new worktree) → run `pnpm db:seed-local` first.** Dev reads a local D1 under `.wrangler/state`, one per worktree (`remoteBindings: false` in `astro.config.mjs`). Do not remove it: `wrangler.jsonc` marks `DB` as `remote: true`, and the remote dev proxy runs on the preview-URL hostname behind Cloudflare Access, so queries fail with "Too many redirects". Do not turn Access off. Without the seed, D1 routes fail with "no such table: offerings". Re-run it when `src/data/api` changes.
- **Changing anything visible (components, styles, copy) → read [docs/design.md](docs/design.md) first** and update it in the same change if a rule changes. Use the shared pieces `Header`, `SectionHeading`, `TextLink`, `cardVariants`, `ResponsiveModal`, `ConfirmDialog`, `ExternalLinkIcon`, `LinkArrow`, `Skeleton` and `ModuleLabelChips`; mechanical rules live in [tests/policy/design-rules.test.ts](tests/policy/design-rules.test.ts) and [.oxlintrc.json](.oxlintrc.json).
- **Refreshing course data (`scraper/`, `src/data/api/`, D1)** → follow [Refresh the latest course data](#refresh-the-latest-course-data) below. Scraper flags, invariants and publishing details → [scraper/README.md](scraper/README.md).
- Changing pages, components, rendering/on-demand routes, analytics, or adding a tracked event → [src/README.md](src/README.md).
- **Analytics event rule:** enrich `$pageview` (`setPageViewProperties`) or add a prop to an existing event instead of duplicating; add to `ANALYTICS_EVENTS` ([analytics-events.ts](src/lib/analytics-events.ts)) for PostHog-only product/UX events, and also `GA4_FORWARDED_EVENTS` ([analytics.ts](src/lib/analytics.ts)) only for macro conversion/SEO outcomes; debounce searches (≥800ms) and coalesce rapid clicks.
- D1 schema, `db:*` scripts, local seeding, or how build-time and edge code consume data → [db/README.md](db/README.md).
- How the static build, D1 routes, data flow and architectural decisions fit together → [docs/architecture.md](docs/architecture.md).
- Workers Builds, preview deploys, secrets, archive worker, cache purge, MCP/vacancy kill switches, or crawler access → [docs/deployment.md](docs/deployment.md).
- Changing a font, weight, OpenType feature, `src/assets/fonts/` or `scripts/fonts/subset-fonts.py` → [docs/fonts.md](docs/fonts.md).
- Adding a Markdown renderer for a page layout, `/.well-known/search`, `Accept: text/markdown` rewrites or `scripts/markdown/` → [docs/markdown.md](docs/markdown.md).
- Adding or changing an MCP/WebMCP tool, input schema, rate limit, logging or `/mcp` behaviour → [docs/mcp.md](docs/mcp.md).
- Vacancy sweep scheduling, NTU vacancy parsing, `VACANCY_SWEEP_DISABLED`, back-off, storage or `/api/vacancies` → [docs/vacancies.md](docs/vacancies.md).
- Opening a pull request → fill in every section of [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md); human-facing orientation → [README.md](README.md).

## Refresh the latest course data

Scrape and check (local files only, safe any time), from `scraper/`:

```bash
cd scraper && python3 main.py --refetch
```

Read the `[Check]` report. `PROBLEM:` lines or exit 1 means do not publish. Notes
(`+N -N ~N`, orphaned exams, `day=0` slots) are informational. Gate details:
[scraper/README.md](scraper/README.md).

Publish is two destinations, both needed. **Ask the user before this step:** `--load` writes
to production D1 and the push below triggers a site rebuild. One approval covers one publish.
If the check failed, report it and do not reach for `--force` unless the user says so.

```bash
NTU_MODS_D1=ntu-mods pnpm -C .. db:pull   # local sqlite must mirror the DB being loaded
python3 main.py --load --upsync             # reuses the scrape; check runs again
pnpm -C .. db:verify                        # D1 matches src/data/api exactly
```

`--load --upsync` writes D1 and `src/data/api`; stopping halfway leaves them disagreeing, so say
so if it happens. Then commit and push `src/data/api` (plus `scraper/data/exams/*.csv` if it
changed): the push is what makes the site show new data. `ntu-mods-archive` is connected to Git,
so the same push rebuilds it.

### Automated daily PR

`.github/workflows/data-refresh.yml` scrapes at 08:00 SGT and opens or updates a `data/auto-refresh`
PR when data changed, then dispatches CI on it (a PR opened with `GITHUB_TOKEN` does not trigger
`pull_request` by itself).
There is only ever one refresh PR: each day with new data rebuilds the branch from the latest
`main`, so merge whichever is open. Commits pushed to the branch by hand are replaced on the next
rebuild; merge first and follow up separately.

The PR already holds the changelog release for the refresh, written by
`scraper/changelog_entry.py` from a fixed template (one "Data" item each for courses, class
timetables and exams, only where they changed). Change the wording in the template, not the PR. **Merging is the publish approval:**
`.github/workflows/data-publish.yml` runs on every push to `main` that changes
`src/data/api/{metadata,indexes,exams}`. It loads production D1 from the committed JSON, runs
`pnpm db:verify` and purges the Cloudflare cache, while Workers Builds deploys the site. Check that run after merging. If it
fails (for example the >20% row-drop guard), D1 keeps the previous data; rerun it by hand with the
semester, and `force` only if the drop is real. Each run loads everything that changed since the
last successful publish, so a failed or skipped run is caught up by the next one. Setup: [deployment.md](docs/deployment.md#data-publish).

A local `--load --upsync` publish still works; its push to `main` triggers the same workflow, which
reloads the same data harmlessly.

## Other datasets

- **Venues and terrain:** `scraper/venues.py` rebuilds `src/data/venues/` and `scraper/terrain.py`
  refreshes the OpenStreetMap terrain; see [scraper/README.md](scraper/README.md). After venue
  changes, follow its walking-routes steps and rerun `pnpm db:seed-walks`.
- **Academic calendar (once a year):** `cd scraper && python3 academic_calendar.py`, read the check,
  then add `--upsync` and commit `src/data/api/calendar.json`. Details:
  [scraper/README.md](scraper/README.md#academic-calendar).
- **Changelog:** after a data refresh add a "Data" item to `CHANGELOG` in
  `src/config/changelog-data.tsx`. The daily PR does this itself; after a local refresh run
  `python3 scraper/changelog_entry.py --write` before committing, then `pnpm format:write`. `/developers/freshness` and the navbar's "Updated" date read the
  newest one; CI clones are shallow, so only the changelog moves the date there ([data-updates.ts](src/lib/server/data-updates.ts)).
  Note: release IDs include `items.length`, so appending an item to an existing release re-flags it
  as unseen for users who already saw that release.

# Agent runbook

Repository map: [README.md](README.md). Flags and invariants: [scraper/README.md](scraper/README.md). Post-publish checks: [db/README.md](db/README.md).

Changing anything visible (components, styles, copy): follow [docs/design.md](docs/design.md), and update it in the same change if a rule must change.

## Refresh the latest course data

Scrapes the newest semester from the NTU portals and republishes it. One
command does scrape → convert → check; publishing is two flags. About 2 min
with 4 workers. Run from `scraper/`. Deps are installed globally; no venv.

### 1. Scrape and check (local files only, safe to run any time)

```bash
cd scraper && python3 main.py --refetch
```

Defaults to the newest semester the portal lists (`-s "2026;2"` to pin one).
Writes `data/0{2,2b,3,4,5}_*.json` and `data/exams/*.csv`, then prints a
`[Check]` report comparing the result against what is live in `src/data/api`.

Read the report. `OK — safe to publish` means the gate passed. Otherwise it
lists `PROBLEM:` lines and exits 1 — do not publish. Typical causes:

- total far below live → portal served an error/partial page. Re-run.
- surviving courses lost `description`/`gradeType` → content portal failed. Re-run.
- exam timetable not released yet → it says so and keeps/empties the exams file. Fine to publish courses.

Notes (`+N -N ~N`, orphaned exams, `day=0` slots) are informational. Dozens of
courses added/removed per run is normal churn.

To re-run only the gate: `python3 check.py "2026;2"`. To refresh only exams:
`python3 main.py --scope exams --refetch`.

### 2. Publish — two destinations, both needed. Ask first.

`--load` writes to production D1 and the push below triggers a site rebuild.
Confirm with the user before this step.

```bash
NTU_MODS_D1=ntu-mods pnpm -C .. db:pull        # local sqlite must mirror the DB being loaded
python3 main.py --load --upsync                   # reuses the scrape from step 1; check runs again
pnpm -C .. db:verify                           # D1 matches src/data/api exactly
```

`--load` refuses a >20% row drop without `--force`. `--dry-run` previews either flag.

### 3. Ship

Commit and push `src/data/api` (and `scraper/data/exams/*.csv` if it changed).
The push is what makes the site show the new data; `--load` alone does not.
If `ntu-mods-archive` is not connected to Git, also run `pnpm build:archive && pnpm deploy:archive` so historical offering snapshots stay in sync, then verify with `pnpm verify:archive`.

```bash
git add src/data/api scraper/data/exams
git commit -m "chore(data): refresh AY2026 S2 course data"
```

### Automated daily PR

`.github/workflows/data-refresh.yml` scrapes the newest semester at 03:00 SGT
(19:00 UTC) with `python3 main.py --refetch --workers 2`, then runs
`python3 main.py --upsync` (which reuses that scrape). A failed check fails the
workflow and opens no PR. When `src/data/api` or `scraper/data/exams` changed
it uploads a `scrape` artifact and opens or updates one PR from
`data/auto-refresh` to main. It only rewrites that branch when the data differs
from what the PR holds, and closes the PR when main already matches NTU. PRs
opened with `GITHUB_TOKEN` do not trigger CI: close and reopen the PR (or push
a commit) to run CI.

Publish from that PR before merging (CI has no Cloudflare secrets). The PR body
has the exact run id:

```bash
gh pr checkout data/auto-refresh                 # db:verify compares against this src/data/api
gh run download <run id> -n scrape -D scraper/data
NTU_MODS_D1=ntu-mods pnpm db:pull
(cd scraper && python3 main.py --load)
pnpm db:verify
```

If `ntu-mods-archive` is not connected to Git, run
`pnpm build:archive && pnpm deploy:archive && pnpm verify:archive` from the same
checkout. Add the changelog "Data" item (below) on the branch last, then merge.
The merge deploys `src/data/api`, and the deploy purges the Cloudflare cache
because the data changed ([deployment.md](docs/deployment.md) "Cache purge").

## Other datasets

- **Venues and terrain:** `scraper/venues.py` rebuilds `src/data/venues/` and
  `scraper/terrain.py` refreshes the OpenStreetMap terrain; see
  [scraper/README.md](scraper/README.md). After venue changes, follow its
  walking-routes steps and rerun `pnpm db:seed-walks`.
- **Academic calendar:** once a year, see below.
- **Changelog:** after a data refresh add a "Data" item to `CHANGELOG` in
  `src/config/changelog-data.tsx`; `/developers/freshness` and the navbar's
  "Updated" date read the newest one ([docs/design.md](docs/design.md) line 151,
  [data-updates.ts](src/lib/server/data-updates.ts)).

Details: [scraper/README.md](scraper/README.md).

## Refresh the academic calendar (once a year)

When NTU confirms a new academic year's calendar, run
`cd scraper && python3 academic_calendar.py`, read the check, then add
`--upsync` and commit `src/data/api/calendar.json`. Details:
[scraper/README.md § Academic calendar](scraper/README.md#academic-calendar).

# Agent runbook

Repository map: [README.md](README.md). Scraper flags, checks, publishing and data invariants:
[scraper/README.md](scraper/README.md). Post-publish checks: [db/README.md](db/README.md).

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
changed): the push is what makes the site show new data. If `ntu-mods-archive` is not connected
to Git, also run `pnpm build:archive && pnpm deploy:archive`, then `pnpm verify:archive`.

### Automated daily PR

`.github/workflows/data-refresh.yml` scrapes at 03:00 SGT and opens or updates a `data/auto-refresh`
PR with a `scrape` artifact when data changed. PRs opened with `GITHUB_TOKEN` do not trigger CI:
close and reopen the PR (or push a commit) to run CI.

Publish from that PR before merging (CI has no Cloudflare secrets); the PR body has the exact run id:

```bash
gh pr checkout data/auto-refresh               # db:verify compares against this src/data/api
gh run download <run id> -n scrape -D scraper/data
NTU_MODS_D1=ntu-mods pnpm db:pull
(cd scraper && python3 main.py --load)
pnpm db:verify
```

If `ntu-mods-archive` is not connected to Git, run
`pnpm build:archive && pnpm deploy:archive && pnpm verify:archive` from the same checkout. Add the
changelog "Data" item (below) on the branch last, then merge. The merge deploys `src/data/api`,
and the deploy purges the Cloudflare cache when data changed
([deployment.md](docs/deployment.md#cache-purge)).

## Other datasets

- **Venues and terrain:** `scraper/venues.py` rebuilds `src/data/venues/` and `scraper/terrain.py`
  refreshes the OpenStreetMap terrain; see [scraper/README.md](scraper/README.md). After venue
  changes, follow its walking-routes steps and rerun `pnpm db:seed-walks`.
- **Academic calendar (once a year):** `cd scraper && python3 academic_calendar.py`, read the check,
  then add `--upsync` and commit `src/data/api/calendar.json`. Details:
  [scraper/README.md](scraper/README.md#academic-calendar).
- **Changelog:** after a data refresh add a "Data" item to `CHANGELOG` in
  `src/config/changelog-data.tsx`. `/developers/freshness` and the navbar's "Updated" date read the
  newest one; CI clones are shallow, so only the changelog moves the date there ([data-updates.ts](src/lib/server/data-updates.ts)).

# NTU Course Scraper

Part of [NTUMods](../README.md). How the site consumes this data: [db/README.md](../db/README.md). Setup and flow are in [AGENTS.md](../AGENTS.md).

Scrapes the [NTU class schedule portal](https://wish.wis.ntu.edu.sg/webexe/owa/aus_schedule.main),
the course-content portal and the exam-timetable portal, and turns them into the
JSON files per semester that the site consumes. Flags and pipeline details: run
`python3 main.py --help`. Only the exam CSVs are committed (`data/.gitignore`
drops the JSON).

## Setup

Python 3.12. Deps: `pip install -r requirements.txt` (`requests`, `beautifulsoup4`;
`liteparse` only for `academic_calendar.py`; `anthropic` + `python-dotenv` only for `compare_agent.py`).

## Portal traps

- Always quote semester codes: `"2025;2"` not `2025;2`; `;` is a shell separator.
- The portal's semester list is not chronologically ordered; `main.py` sorts by code, never by list position.
- Special terms have far fewer courses, so low counts there are normal.
- Special terms (`S`/`T`) have no UE exam timetable.
- The exam timetable comes from `exam_timetable_und.Get_detail`, which needs a per-semester `p_plan_no`. `portal.fetch_exam_plans()` reads the released plans off the portal's option page automatically; `--plan-no` is an escape hatch.
- If the timetable isn't released yet the existing CSV is kept, or an empty `05_exams` is written when there is none. NTU keeps revising the timetable through the semester, so re-run with `--scope exams --refetch` rather than trusting a CSV fetched once.
- A course under several programmes appears once in mdata with all programmes in `searchKeys`.
- `--load` never touches `src/data/api`; `--upsync` never touches D1.

## Publishing traps

Two independent destinations; both are needed:

| Flag       | Publishes to                                                                 |
| ---------- | ---------------------------------------------------------------------------- |
| `--load`   | Cloudflare D1, read by the on-demand historic-snapshot route                 |
| `--upsync` | `src/data/api`, used by prerendered pages and the client's bulk JSON build   |

A load is a `DELETE` of that scope's rows followed by `INSERT`s, applied atomically through `wrangler d1 execute`. Replace rather than merge, because merging cannot express a cancelled index. The loader stages into `db/ntu-mods.sqlite`, which must be a replica of the database being loaded. `pnpm db:pull` and the loader both default to `ntu-mods` (override with `NTU_MODS_D1`), so pull before you load. It refuses a >20% row drop without `--force`.

`src/data/api/semesters.json` is generated at build time from the metadata files; a new semester appears once its metadata lands. Afterwards verify from the repo root with `pnpm db:verify`: D1 must match `src/data/api` exactly. The daily data PR's description comes from `pr_summary.py`, which lists the courses, indexes and exams that changed against `main` (`python3 pr_summary.py` shows the same for a local `--upsync`). On `main`, the Data publish workflow does the load and the verify from the committed JSON after a merge ([deployment.md](../docs/deployment.md#data-publish)).

## Academic calendar

`academic_calendar.py` reads NTU's semester calendar PDF (linked from the
[academic calendars page](https://www.ntu.edu.sg/admissions/matriculation/academic-calendars))
into `src/data/api/calendar.json`, keyed by academic year. It feeds the
`/calendar` page, the `/calendar.ics` subscription feed, the open
`/data/api/calendar.json` file, and the timetable's `.ics` export.

```bash
python3 academic_calendar.py                        # newest confirmed calendar: parse + check only
python3 academic_calendar.py --upsync               # ...and merge into src/data/api/calendar.json
python3 academic_calendar.py --year 2028 --indicative   # a provisional calendar (never replaces a confirmed one)
python3 academic_calendar.py --pdf file.pdf         # a local copy
```

**PDF trap:** the calendar is a designed one-page grid, and NTU marks teaching, recess and exam weeks only by cell colour. [LiteParse](https://github.com/run-llama/liteparse) gives positioned text and the filled shapes behind it, so the script locates each month grid by its header bar, places every day number under a weekday column, reads the grey week number left of each row, and matches each cell's fill to the nearest legend swatch. Red day numbers are days without classes. Dates printed as "TBA" are left out with a `NOTE:`. Special Term is not read.

## Programme AU requirements

`programme_au.py` reads NTU's "Summary of Academic Unit Requirements for Degree Programme at NTU" PDF for one admission cohort into `src/data/api/programme-au/<cohort>.json` (e.g. `2026-2027.json`) and updates `src/data/api/programme-au/cohorts.json`. It needs `liteparse` (see Setup). The data feeds `/tools/au-requirements`, the BDE quota lookup on `/bde`, the timetable's typical-load cue and the `get_programme_au` tool.

```bash
python3 programme_au.py                        # download the default AY2026-27 PDF, parse + check, write scratch JSON
python3 programme_au.py --pdf file.pdf         # parse a local PDF instead
python3 programme_au.py --url https://...      # download from another URL
python3 programme_au.py --dry-run              # run the checks and print what would change; write nothing
python3 programme_au.py --upsync               # ...and publish to src/data/api/programme-au after checking
python3 programme_au.py --force                # publish despite check failures (read them first)
```

Read the `[Check]` report. `WARN:` lines are verified quirks in NTU's printed PDF (listed in `programme_au.py`) and do not block publishing. `PROBLEM:` lines or exit 1 are deadstops: do not publish, and do not reach for `--force` without checking the source PDF. The gates cover cohort metadata and the four footnotes, unique programme IDs and names, all nine categories and at least 400 populated programmes, total AU range, row and column AU sum invariants, and on `--upsync` a programme count drop over 15% or overwriting a cohort with an older `updatedOn`. Historical cohorts are preserved: `--upsync` replaces only that cohort's file and merges its entry into `cohorts.json` newest first, leaving other cohorts untouched. Commit the changed files under `src/data/api/programme-au/`.

## Walking routes (D1 `walks` table)

`/api/walk` routes through MazeMap once per pair, then keeps the answer in the `walks` D1 table (and the edge cache), so a pair is never routed twice. Seed the busiest pairs up front so their first request is already a hit:

```bash
pnpm db:seed-walks --limit 3000      # polite, resumable; writes db/out/walks.sql
npx wrangler d1 execute DB --remote --file db/out/walks.sql
```

Pairs are venues with back-to-back classes (next starts within an hour of the last ending), ranked by class count. `--sem` picks the semester (default the newest), `--workers` is how many calls run at once.

**When the venue data changes** (`scraper/venues.py` rebuilt), purge and reseed: bump `ROUTE_CACHE_VERSION` in `src/lib/walk-route.ts`, run `npx wrangler d1 execute DB --remote --command "DELETE FROM walks"`, then seed again. Old rows are ignored by version even before the delete.

## Semester codes

`YYYY;S` where `YYYY` is the **academic** year: `2025;1` = Aug–Nov 2025, `2025;2` = Jan–Apr 2026, `2025;S` / `2025;T` = special terms in mid-2026. Exam CSVs are named by calendar span: `exams-2025-2026-s2.csv`.

## Optional: validation agent

`compare_agent.py` cross-checks scraped output against the live portal using Claude. It needs `ANTHROPIC_API_KEY` in `.env` and calls Anthropic's API. Not part of the pipeline.

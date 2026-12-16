# Index vacancies

Part of [NTUMods](../README.md). How the site shows vacancies and waitlists per index without sending visitor traffic to NTU.

## Source

NTU's public "Check Vacancies" page: `POST https://wish.wis.ntu.edu.sg/webexe/owa/aus_vacancy.check_vacancy2` with the form field `subj=<course code>`. No sign-in. The reply is an HTML table: index, vacancies, waitlist length, then that index's classes. It only covers the semester NTU is registering (its header says "Check Vacancies, 2026 2"). An unknown or unoffered course returns a short page with `alert("Invalid Course or Course not offered !")`.

Coverage matches our index data for ordinary courses (92 of 92 indexes across a random 20-course sample on 2026-12-04). Some special index blocks are not listed, such as CC0001's 82001 to 82150. The module page counts those as "not on NTU's vacancy page" rather than showing them as full.

The parser is `src/lib/vacancy/parse.ts`, tested against saved real replies in `tests/lib/vacancy/fixtures/`.

## How it runs

```mermaid
flowchart LR
    CRON["Cron, every minute 9am to 10pm<br/>src/worker.ts"] --> SWEEP["One slice of courses<br/>src/lib/server/vacancy/sweep.ts"]
    SWEEP -- "1 request at a time,<br/>jittered gaps" --> NTU[NTU vacancy page]
    SWEEP --> D1[("D1: vacancy_latest,<br/>vacancy_history, vacancy_state")]
    D1 --> API["/api/vacancies<br/>edge-cached 60s"]
    API --> UI["Module page table, registered<br/>modules, index picker"]
```

- **Visitors never reach NTU.** `/api/vacancies` only reads D1, and the whole semester is one cached response, so each Cloudflare location reads D1 at most once a minute.
- **The load on NTU is fixed by the schedule**, not by traffic. Each course is hashed to one minute of the cycle (`inSlice` in `src/lib/vacancy/schedule.ts`), so a full pass is spread evenly across it. Within a run, requests go one at a time in a shuffled order. Request `i` starts at a random point in its own window of `40s / slice size`, measured from the start of the run, so reply times are absorbed by the gaps rather than added to them. No request starts after 45s, so even one that hits the 10s timeout ends before the next run; any courses left over are read on the next pass and the run logs `deadline` in its `reason`. A lease in `vacancy_state` (taken in one statement, expiring after 70s, and released only by the run that holds it) stops two runs overlapping.
- **Opening hours.** NTU's vacancy page only answers from 9am to 10pm Singapore time, and otherwise replies with a notice saying so. The cron trigger only fires in those hours (`* 1-13 * * *` in `wrangler.jsonc`, which is UTC). The handler checks again and returns `closed` without asking (`ntuVacancyPageOpen` in `src/lib/vacancy/schedule.ts`), so a manual run or a changed schedule cannot read a closed page, A run checks the clock again before every request, so one that reaches 10pm stops on time with `closing time, N left for tomorrow` in its `reason`, keeping what it read. NTU's notice is also recognised as a last resort. Neither counts as a failure. Overnight readings therefore keep their 10pm age.
- **Cadence** (`vacancyModeFor`): every 10 minutes from six weeks before teaching week 1 to the end of week 2 (registration and add/drop), hourly from week 3 until exams start, and off otherwise. NTU publishes no registration dates, so the window is derived from `src/data/api/calendar.json`. A semester with no published calendar reads hourly.
- **Open tabs** refetch `/api/vacancies` on the feed's `intervalMinutes` (10 in registration, 60 in term, and hourly when the sweep is off or the last request failed), pausing while the tab is hidden and catching up when it becomes visible again.
- **Needs Workers Paid.** A registration run makes about 120 subrequests (NTU plus D1), over the free plan's 50 per invocation.
- At about 1,150 courses, that is roughly 2 requests a second during registration and 1 every 3 seconds during term.

The same text is shown to students through the (i) next to "Updated N min ago" (`VACANCY_INFO` in `src/lib/vacancy/format.ts`). Change both together.

Vacancies are coloured the same wherever they show (`vacancyTone` in `src/lib/vacancy/format.ts`): none left in `destructive`, 1 to 5 (`LOW_VACANCIES`) in `warning`, more in the surrounding text colour.

## Backing off

- A run stops at the first non-200 reply, network error or timeout (10s), reply slower than 5s, or page the parser does not recognise.
- Three failed runs in a row trip a circuit breaker stored in `vacancy_state`. Sweeps then pause for 30 minutes. After a pause the breaker is half-open: the first failed run pauses again, for twice as long, up to a cap of 8 hours (30, 60, 120, 240, 480, 480 minutes). The trip count stops growing at the cap. One clean run resets it.
- A `Retry-After` header on an error reply (seconds or an HTTP date) trips the breaker at once and pauses for at least that long, capped at 24 hours. The back-off picks up from there, so the next pause is never shorter.
- If NTU reports a different semester from our newest one, the run stores nothing, and the next check is an hour later. It does not count towards the back-off. This happens around a data refresh. Publish the new semester to clear it. After 6 mismatched runs in a row (6 hours) the run's log line carries an `alert` and is logged as an error.
- The User-Agent is a generic `vacancy-sync/1.0`, and nothing from visitors is sent upstream.

**Kill switch.** Set the `VACANCY_SWEEP_DISABLED` secret to any value and the next cron run does nothing. The site keeps showing the last readings with their real age.

```bash
npx wrangler secret put VACANCY_SWEEP_DISABLED --name ntu-mods
npx wrangler secret delete VACANCY_SWEEP_DISABLED --name ntu-mods   # turn it back on
```

## Storage

Schema: `db/migrations/0005_vacancies.sql`, plus an index on `vacancy_latest (at)` in `0006` for finding the newest reading.

| Table             | What                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------- |
| `vacancy_latest`  | One row per course: when NTU was asked and `{"<index>": [vacancies, waitlist]}`                   |
| `vacancy_history` | A row only when an index's numbers change (and its first reading), so a quiet index costs one row |
| `vacancy_state`   | The circuit breaker and the run lease                                                             |

## Readers

| Reader                           | What                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/vacancies`             | The whole semester's latest readings, edge-cached 60s                                                                                                                                                                                                                                                                                                                          |
| `GET /api/vacancy-history?code=` | Per index, how long it took to go full (`timeToFull` in `src/lib/vacancy/history.ts`), edge-cached 300s per module. A cache miss counts against its own `VACANCY_HISTORY_LIMITER` (300 a minute per IP, generous because students share campus IPs), so made-up codes cannot run up D1 reads. Drives the Filled column of the module page table, shown once a fill is recorded |
| `get_vacancies` (MCP and WebMCP) | One course's readings; `/mcp` keeps the feed per isolate for 60s (`src/astro/pages/mcp.ts`)                                                                                                                                                                                                                                                                                    |
| Generator "Skip full indexes"    | `withoutFullIndexes` in `src/lib/vacancy/filter.ts`; keeps locked modules, unlisted indexes, and a module whose indexes are all full                                                                                                                                                                                                                                           |

## Logs

Each run logs one line, `{"vacancySweep": {status, sem, slice, fetched, changed, reason, alert}}`. `status` is `done`, `stopped` (with a `reason`), `paused`, `busy` (another run holds the lease), `off`, `closed` (NTU's page is shut for the night), `semester-mismatch` or `no-semester`. Find them in Workers Logs for `ntu-mods`; a line with `alert` is logged at error level.

## Local testing

`pnpm db:seed-local` applies the migration. To run one real slice against NTU:

```bash
pnpm build
npx wrangler dev --local --config dist/server/wrangler.json --persist-to .wrangler/state --test-scheduled
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*+*+*+*+*"
```

That sends about 115 requests to NTU over a minute during registration, the same as one production run. Do not loop it.

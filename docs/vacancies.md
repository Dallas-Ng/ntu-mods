# Index vacancies

Part of [NTUMods](../README.md). How the site shows vacancies and waitlists per index without sending visitor traffic to NTU.

## Source

NTU's public "Check Vacancies" page: `POST https://wish.wis.ntu.edu.sg/webexe/owa/aus_vacancy.check_vacancy2` with the form field `subj=<course code>`. No sign-in. The reply is an HTML table: index, vacancies, waitlist length, then that index's classes. It only covers the semester NTU is registering (its header says "Check Vacancies, 2026 2"). An unknown or unoffered course returns a short page with `alert("Invalid Course or Course not offered !")`.

Coverage matches our index data for ordinary courses (92 of 92 indexes across a random 20-course sample on 2026-12-04). Some special index blocks are not listed, such as CC0001's 82001 to 82150. The module page counts those as "not on NTU's vacancy page" rather than showing them as full.

Visitors never reach NTU. `/api/vacancies` only reads D1, and the whole semester is one cached response, so each Cloudflare location reads D1 at most once a minute. The scheduler, lease, opening-hours checks, cadence and storage live in `src/lib/vacancy/` and `db/migrations/0005_vacancies.sql`.

**Needs Workers Paid.** A registration run makes about 120 subrequests (NTU plus D1), over the free plan's 50 per invocation.

## Backing off

The back-off state and circuit breaker are stored in D1. A run stops at the first non-200 reply, network error or timeout (10s), reply slower than 5s, or page the parser does not recognise. Three failed runs in a row trip the breaker; sweeps pause for 30 minutes, and each later failed half-open probe doubles the pause up to a cap of 8 hours. One clean run resets it. A `Retry-After` header trips the breaker at once and pauses for at least that long, capped at 24 hours.

If NTU reports a different semester from our newest one, the run stores nothing, and the next check is an hour later. It does not count towards the back-off. This happens around a data refresh. Publish the new semester to clear it.

**Kill switch.** Set the `VACANCY_SWEEP_DISABLED` secret to any value and the next cron run does nothing. The site keeps showing the last readings with their real age.

```bash
npx wrangler secret put VACANCY_SWEEP_DISABLED --name ntu-mods
npx wrangler secret delete VACANCY_SWEEP_DISABLED --name ntu-mods   # turn it back on
```

## Local testing

`pnpm db:seed-local` applies the migration. To run one real slice against NTU, use the scheduled handler in `wrangler dev --test-scheduled` with `pnpm build`.

That sends about 115 requests to NTU over a minute during registration, the same as one production run. Do not loop it.

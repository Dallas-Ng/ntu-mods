# Data and database

Part of [NTUMods](../README.md). System overview: [docs/architecture.md](../docs/architecture.md). Site code that reads this data: [src/README.md](../src/README.md).

Course data is produced by [`scraper/`](../scraper/README.md), which also documents publishing (`--load`, `--upsync`), semester codes and data invariants. This page covers how the site consumes that data.

D1 and `src/data/api` are written independently, so a semester is only fully live once both are published. `--load` updates D1; `--upsync` updates `src/data/api`, and the push that commits those JSON files is what rebuilds the site. Both destinations are needed.

`pnpm dev` and `pnpm build` run `pnpm data` first. It reads `src/data/api` directly, so neither it nor prerendering touches D1 or `db/*.sqlite`. The local SQLite file exists only for the `db:*` scripts (seed, build, pull, verify, dump): staging a load before it is applied to D1, and verifying that D1 matches the JSON. `pnpm db:pull` downloads the remote database and needs wrangler auth.

`pnpm dev` requires `pnpm db:seed-local` first; re-run it when `src/data/api` changes.

The D1 schema lives in `migrations/`. The current semester is derived, not configured: the newest semester with offerings, from `src/data/api` for prerendered pages and the client, and from D1 for on-demand routes. When a new semester arrives, publish it and rebuild; there is nothing to edit.

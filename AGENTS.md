# Agent instructions

Astro + Cloudflare Workers site for NTU course data. Package manager: **pnpm**.

- `pnpm dev` seeds the local D1 on first run, adopts an existing unmarked database, and re-applies migrations when they change (`scripts/db/ensure-local.mjs`); `pnpm db:seed-local` rebuilds from scratch, resetting local-only tables such as walks.
- Ask before writing to production D1 (`main.py --load --upsync`) or deploying; never pass `--force` without explicit approval.
- Verify changes with `pnpm lint`, `pnpm test`, and `pnpm format:check`; policy rules live in `tests/policy/` and `.oxlintrc.json`.
- Cloudflare dashboard settings that are not in the repo: [docs/deployment.md](docs/deployment.md).

# Agent instructions

Astro + Cloudflare Workers site for NTU course data. Package manager: **pnpm**.

- Run `pnpm db:seed-local` before `pnpm dev` in a fresh worktree.
- Ask before writing to production D1 (`main.py --load --upsync`) or deploying; never pass `--force` without explicit approval.
- Verify changes with `pnpm lint`, `pnpm test`, and `pnpm format:check`; policy rules live in `tests/policy/` and `.oxlintrc.json`.
- Cloudflare dashboard settings that are not in the repo: [docs/deployment.md](docs/deployment.md).

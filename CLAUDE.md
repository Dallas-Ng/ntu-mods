# ntu-mods

Astro + Cloudflare Workers site for NTU course data. Package manager: **pnpm**.

- **Running `pnpm dev` (including in a new worktree) → run `pnpm db:seed-local` first.** Dev reads a local D1 under `.wrangler/state`, one per worktree (`remoteBindings: false` in `astro.config.mjs`). Do not remove it: `wrangler.jsonc` marks `DB` as `remote: true`, and the remote dev proxy runs on the preview-URL hostname behind Cloudflare Access, so queries fail with "Too many redirects". Do not turn Access off. Without the seed, D1 routes fail with "no such table: offerings". Re-run it when `src/data/api` changes.
- **Changing anything visible (components, styles, copy) → read [docs/design.md](docs/design.md) first** and update it in the same change if a rule changes. Use the shared pieces `Header`, `SectionHeading`, `TextLink`, `cardVariants`, `ResponsiveModal`, `ConfirmDialog`, `ExternalLinkIcon`, `LinkArrow`, `Skeleton` and `ModuleLabelChips`; mechanical rules live in [tests/policy/design-rules.test.ts](tests/policy/design-rules.test.ts) and [.oxlintrc.json](.oxlintrc.json).
- **Refreshing course data (`scraper/`, `src/data/api/`, D1) → [AGENTS.md](AGENTS.md)**; read it before touching those paths. Scraper flags, invariants and publishing details → [scraper/README.md](scraper/README.md).
- Changing pages, components, rendering/on-demand routes, analytics, or adding a tracked event → [src/README.md](src/README.md).
- D1 schema, `db:*` scripts, local seeding, or how build-time and edge code consume data → [db/README.md](db/README.md).
- How the static build, D1 routes, data flow and architectural decisions fit together → [docs/architecture.md](docs/architecture.md).
- Workers Builds, preview deploys, secrets, archive worker, cache purge, MCP/vacancy kill switches, or crawler access → [docs/deployment.md](docs/deployment.md).
- Changing a font, weight, OpenType feature, `src/assets/fonts/` or `scripts/fonts/subset-fonts.py` → [docs/fonts.md](docs/fonts.md).
- Adding a Markdown renderer for a page layout, `/.well-known/search`, `Accept: text/markdown` rewrites or `scripts/markdown/` → [docs/markdown.md](docs/markdown.md).
- Adding or changing an MCP/WebMCP tool, input schema, rate limit, logging or `/mcp` behaviour → [docs/mcp.md](docs/mcp.md).
- Vacancy sweep scheduling, NTU vacancy parsing, `VACANCY_SWEEP_DISABLED`, back-off, storage or `/api/vacancies` → [docs/vacancies.md](docs/vacancies.md).
- Opening a pull request → fill in every section of [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md); orientation and docs map → [README.md](README.md).

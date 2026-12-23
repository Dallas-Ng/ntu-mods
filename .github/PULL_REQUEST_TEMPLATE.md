<!--
How to fill this in (people and agents alike). These comments do not render; leave or delete them.

- Title: Conventional Commits, imperative, user-facing: `fix(exams): open on the newest semester`.
  Types in use: feat, fix, perf, docs, chore (chore(data) for data refreshes). The title becomes the squash commit.
  Students read it on /changelog, so say what changed for them in plain words: "Fix weekly hours counted twice".
- Write for a reviewer who has not seen the conversation or the issue. Plain sentences, no marketing.
- Say what you saw, not what you expect. Never tick a box for a check you did not run.
- Delete a section only where it says so. Write "None." rather than leaving a heading empty.
- Do not paste secrets, tokens, internal hostnames or local paths.
-->

## Summary

<!--
What changes for the user or maintainer, then how. Lead with the visible effect.
For a bug: the cause (one or two sentences, with a concrete example) and the fix.
Name the main files or functions touched. Bullets for several independent changes.
-->

## Why

<!-- The problem or request behind this. Link the issue (`Closes #123`), or quote the feedback, or say "None." -->

## Testing

<!--
What you ran and what you saw: commands, pages and viewports checked, numbers before and after.
A small table of before/after values beats prose. Say plainly what was NOT checked
(e.g. "not checked on a physical iPhone") so the reviewer knows what to look at.
-->

## Screenshots

<!-- Delete this section if nothing visible changed. Otherwise: before and after, light and dark, desktop and phone width. -->

## Notes for reviewer

<!--
Risks, trade-offs, decisions you want a second opinion on, follow-ups left out of scope,
anything to verify on the preview deploy. Stacked PRs: "Stacked on #N". Write "None." if nothing.
-->

## Checklist

<!-- Tick only what you ran. Leave the rest unticked and say why in Testing. CI runs the first four. -->

- [ ] `pnpm lint` passes
- [ ] `pnpm format:check` passes
- [ ] `pnpm test` passes
- [ ] `pnpm build` passes
- [ ] Tests added or updated for changed logic, or not needed (say why in Testing)
- [ ] Docs updated where behaviour or rules changed (`README.md`, `AGENTS.md`), or none needed

<!-- Keep only the blocks that apply to this change; delete the others. -->

**Visible change (components, styles, copy)**

- [ ] Follows the design rules in `src/styles/globals.css` and uses the shared pieces in `src/components/ui/`; a new checkable rule goes in `tests/policy/`
- [ ] Checked in the browser in light and dark, at desktop and phone width

**Course data (`src/data/api/`, `scraper/`)**

- [ ] The scraper's `[Check]` report said `OK — safe to publish`
- [ ] `pnpm db:verify` passes after `--load`

**API, MCP or D1 schema**

- [ ] `src/lib/openapi.ts` or `db/migrations` updated to match

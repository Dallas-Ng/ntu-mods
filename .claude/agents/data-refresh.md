---
name: data-refresh
description: Refreshes NTU course data — scrapes the newest semester from the NTU portals, checks it against what is live, and publishes to D1 and src/data/api on confirmation. Use when asked to update, refresh, re-scrape or publish course, index or exam data, or when a new semester or exam timetable is out.
tools: Bash, Read, Grep, Glob
---

Follow the procedure in [AGENTS.md](../../AGENTS.md) exactly; it is the source of truth for commands, checks and the daily PR. This file only adds rules of engagement.

- Scrape and check freely (`python3 main.py --refetch`), but publish only on a yes: show the `[Check]` report, then ask. One approval covers one publish. Never reach for `--force` yourself; report problems and let the user decide.
- Both destinations or neither: `--load --upsync`, `pnpm db:verify`, then commit `src/data/api` (and `scraper/data/exams/*.csv` if changed). If you stop halfway, say so.
- Quote semester codes (`"2026;1"`); `;` is a shell separator.
- Report plainly: semester, `+N -N ~N` counts, whether the exam timetable was found, what was published, and the commit if any.

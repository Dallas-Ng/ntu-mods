<h1 align="center">NTUMods</h1>

<p align="center">
  A free, open source timetable planner for Nanyang Technological University students.<br />
  Browse modules, compare class indexes, and build a clash-free timetable without logging into STARS.
</p>

<p align="center">
  <a href="https://ntumods.com">Live site</a> ·
  <a href="https://github.com/Dallas-Ng/ntu-mods/issues/new/choose">Report a bug</a> ·
  <a href="https://github.com/Dallas-Ng/ntu-mods/issues/new/choose">Request a feature</a>
</p>

![NTUMods banner](/public/og-image.png)

**Quick links**

- [Features](#features)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Contributing](#contributing)
- [Changelog](https://ntumods.com/changelog)
- [Developers](https://ntumods.com/developers)

## Features

**Timetable planning**

- Visual timetable builder with named plans, clash detection and an index picker that highlights alternatives
- Index vacancies and waitlists from NTU, refreshed every 10 minutes during registration, on module pages and in the index picker
- Generate mode that produces up to 60 distinct timetables, with constraints for day hours, lunch breaks and spacing, module locks and blocked slots
- Custom courses and blocks (gym, CCA, work) with multiple options, treated as real obstacles during generation
- Walking time between back-to-back classes, shown on the campus map with a warning when the gap is too short
- Share a timetable by URL, export to `.ics` with a preview, or save a screenshot
- Appearance settings for radius, density, contrast, colour palette and table scale, with dark mode. Granular control recolours or fades a class type, or one module, so the classes you skip recede

**Modules and exams**

- Every NTU module and class index, with historical data back to AY2014
- Filter modules by the days and time window you are free
- BDE and topic pages (`/bde`, `/bde/languages`, `/bde/sports`, `/bde/no-exam`, `/topics`, `/topics/*`) listing live modules with filters and Add to timetable
- Objective module labels (no exam in timetable, no prerequisites, pass/fail), with a matching filter
- Search across titles, descriptions and topics, with phrases such as "BDE with no exam not on Friday" turned into removable filters
- Module pages with prerequisites, exam dates, workload information and past index history
- Exam timetable browser with search and grouping
- Academic calendar with a subscription feed for your calendar app
- Favourite modules, and a student links page for STARS, NTULearn, Degree Audit and other portals

**Campus map**

- Search any lecture theatre, tutorial room, hall or canteen on MazeMap, with indoor floor plans from Basement 7 to Level 9
- Walking directions with times, standard, hybrid and satellite views, and shareable links to an exact view
- Browse halls, food, bus stops, car parks and toilets

**Tools** (run in your browser; transcripts are not uploaded)

- CGPA planner: the average grade needed for each honours class, from a manual entry or an uploaded transcript
- FGO optimiser: which modules to Flexible-Grade for the highest CGPA, accounting for earlier FGO and S/U use
- Degree Audit checker: AU progress by requirement, from an uploaded Degree Audit or transcript
- Programme AU requirements, and a side-by-side comparison of up to three programmes
- Timetable wallpaper maker

**For developers and AI assistants**

- Free public module API and public JSON data for modules, indexes and exams, documented in the [developer docs](https://ntumods.com/developers) with an OpenAPI file
- A public, read-only [MCP server](https://ntumods.com/developers/mcp) for Claude, ChatGPT, Claude Code and Cursor, covering module data, timetables, CGPA, FGO and degree progress
- [WebMCP](https://github.com/webmachinelearning/webmcp) support (developer preview), so a supporting browser can let an assistant search modules and generate timetables from your saved plans
- `llms.txt` for AI crawlers and per-page Markdown

**Guides and community**

- Articles on module selection, BDE and CC choices, STARS, exams and the academic calendar
- In-app feedback form and a public changelog

## Built with

[Astro](https://astro.build/) and React, TypeScript, Tailwind CSS with [shadcn/ui](https://ui.shadcn.com/), and Zustand. Course data is scraped from NTU portals by a Python pipeline and served from static JSON plus Cloudflare D1. The site runs on Cloudflare Workers.

## Getting started

You need Node.js 22.5+ and [pnpm](https://pnpm.io/).

```bash
git clone https://github.com/Dallas-Ng/ntu-mods.git
cd ntu-mods
pnpm install
pnpm dev   # first run seeds the local D1
```

Open [http://localhost:4321](http://localhost:4321). When `src/data/api` changes, `pnpm dev` prints a reminder; `pnpm db:seed-local` rebuilds the local database (stop the dev server first, and expect the rebuild to reset local-only tables such as walks and article views).

Useful commands:

| Command              | What it does                         |
| -------------------- | ------------------------------------ |
| `pnpm dev`           | Start the dev server                 |
| `pnpm lint`          | oxlint, `astro check`, and `tsc`     |
| `pnpm format:check`  | Prettier check                       |
| `pnpm test`          | Unit tests (Vitest)                  |
| `pnpm test:e2e`      | End-to-end tests (Playwright)        |
| `pnpm build`         | Production build                     |
| `pnpm preview:build` | Build and serve locally on port 8787 |

## Project structure

| Path                | Contents                                     |
| ------------------- | -------------------------------------------- |
| `src/`              | Pages, components, hooks, and server helpers |
| `scraper/`          | Python scrapers that produce the course data |
| `db/`               | D1 schema and database tooling               |
| `content/articles/` | Markdown articles                            |

## Contributing

Contributions of every size are welcome, whether that is a typo fix, a bug report, or a new feature. You do not need to be an NTU student to help.

**Ways to help**

- Report a bug or suggest an idea through an [issue](https://github.com/Dallas-Ng/ntu-mods/issues/new/choose)
- Fix a bug or improve the documentation
- Improve accessibility, performance, or the mobile experience
- Write or improve an article in `content/articles/`

**How to contribute**

1. For anything beyond a small fix, open an issue first so we can agree on the approach.
2. Fork the repository and create a branch, for example `feat/my-feature`.
3. Make your change, then run `pnpm lint`, `pnpm format:check` and `pnpm test`.
4. Open a pull request and fill in the template.

Setup steps and the full checklist are in [CONTRIBUTING.md](CONTRIBUTING.md). Report security issues privately, see [SECURITY.md](SECURITY.md). Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md). If you get stuck, open an issue or ask in your pull request; questions are welcome.

Maintainers: `python3 scraper/main.py --help` covers course data refreshes, and [data-publish.yml](.github/workflows/data-publish.yml) shows how a refresh is published. Cloudflare dashboard settings are in [docs/deployment.md](docs/deployment.md).

## Support

NTUMods is free and maintained by one person. If it saved you time, you can [buy me a coffee](https://buymeacoffee.com/dallasng) or sponsor on [GitHub](https://github.com/sponsors/Dallas-Ng).

## License

The source code in this repository is released under the [MIT License](LICENSE.txt). That licence covers the source code only.

- **Course data (`src/data/`, `scraper/data/`):** Underlying NTU module, class index, exam, academic calendar and programme AU data originates from public NTU sources and is not covered by the MIT licence. NTUMods grants no licence over NTU's underlying data; reuse is subject to NTU's rights and terms.
- **Articles (`content/articles/`):** Remain with their authors unless stated otherwise.
- **Fonts (`scripts/fonts/source/`):** Bundled fonts are licensed under the SIL Open Font License (see the `OFL-*.txt` files there).

For questions or data enquiries, email [feedback@ntumods.com](mailto:feedback@ntumods.com).

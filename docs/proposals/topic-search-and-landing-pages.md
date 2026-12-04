# Proposal: finding modules by intent

Status: accepted, 4 December 2026. Being built in one session. Phases below order the work; they are not release dates. Decisions are in section 6.

Part of [NTUMods](../../README.md). Related: [architecture.md](../architecture.md), [design.md](../design.md), [mcp.md](../mcp.md), [markdown.md](../markdown.md).

## Summary

Students arrive with a need ("a language BDE", "something about AI", "no exam"), not a course code. Today `/mods` matches codes and titles by substring, BDEs are a query-string filter, and the intent-shaped traffic lands on articles that send only about a quarter to a third of readers on to modules.

The recommendation, in one line each:

1. **Fix search before building anything new.** Short queries are noisy ("ai" matches 61 titles, 14 about AI), several common terms return nothing, and a module offered only in the other semester looks as if it does not exist. This is small and can ship before STARS.
2. **Make `/bde` a real page**, then add a short, fixed list of BDE sub-pages built from data we already have (languages, sports, no exam in the timetable). Each page lists live modules with "Add to timetable", not only links.
3. **Search titles and descriptions with a synonym list and a small rule-based intent parser** that turns phrases like "BDE with no exam" into the filters we already have. Share it with the MCP server and WebMCP. Hold semantic (vector) search until the logs show keyword search is not enough.
4. **Do not label anything "easy" or "fun" from third-party sources.** Show objective labels now, and collect our own anonymous, numbers-only ratings for subjective ones, published only above a minimum number of responses.

## 1. Problem and evidence

### What the site does today

- `/mods` search is `filterModules` in `src/lib/filter-modules.ts`: a case-insensitive substring match on code and title only. Descriptions are not searched, and the bulk file it runs on (`public/data/api/modules.json`, built by `buildModules` in `scripts/build-static-data.mts`) carries no description.
- "Only modules offered this semester" is on by default (`currentOnly` in `src/components/mods/mods-page.tsx`), so a module offered only in Semester 1 matches nothing in Semester 2.
- BDEs are `/mods?moduleType=GLOAD`, linked from the navbar (`src/components/nav/menus.ts`). The category is derived from programme codes by `deriveCategories` in `src/lib/server/db/json-source.ts`. `/mods` is canonical for every filter combination (`src/astro/pages/mods/index.astro`), so no BDE view is indexable.
- BDE intent is served by 14 articles in `content/articles/` (about 24,000 words), which link to `/mods?moduleType=GLOAD` and to individual modules.
- The MCP and WebMCP `search_modules` tool reuses `filterModules` (`src/lib/mcp/shared.ts`), so agents inherit the same code-and-title limits. Its description says so: "Search NTU modules by code or title" (`src/lib/webmcp/definitions.ts`).

### What students search for (PostHog, project 442406)

`mod_searched` fires after a 300 ms debounce with `search_term` (`src/components/mods/mods-search-input.tsx`), so raw counts include partial typing. Where it matters, the figures below use the last term in each session.

| Measure | Value | Window |
| --- | --- | --- |
| `mod_searched` events / users | 54,862 / 3,686 | 60 days |
| Events that do not start like a code | 58% (3,398 users) | 60 days |
| Sessions whose last search was not a code | 2,857 | 60 days |
| ...that went on to view a module | 51.1% (code searches: 58.1%) | 60 days |
| ...that added a module to the timetable | 13.8% (code searches: 18.6%) | 60 days |

Topic searches convert worse than code searches at both steps. Closing that gap is the main in-site goal.

Searches grouped by intent over 180 days (users):

| Intent | Users | Examples of last terms |
| --- | --- | --- |
| Languages | 537 | korean, chinese, thai, japanese, spanish, french, sign language |
| Sports | 235 | badminton, tennis, pilates, volleyball, basketball |
| AI | 180 | ai, artificial intelligence, machine learning |
| "bde" itself | 120 | bde |
| Sustainability | 74 | sustainability, sustainable finance |
| "fun", "interesting" | 12 | |
| Pass/Fail, S/U | 5 | |
| Online | 4 | |
| Exam-related | 3 | |
| "UE", unrestricted | 2 | |

The key finding: **inside the site, students type topics, not qualities.** "Easy", "no exam" and "online" are almost never typed into `/mods`. That demand exists, but it arrives from Google on articles (below). So in-site search should get much better at topics, and the quality-shaped intents belong on landing pages that can rank.

### Searches that fail today

Checked offline against Semester 2 titles and codes, with the default "this semester only" filter:

- **No results:** `bde` (29 sessions in 90 days, the single most common final term), `csl`, `nie`, `fyp`, `excel`, `swim`, and Semester 1 only modules: `astronomy` (SP0051), `blue planet` (ES5003), `russian` (LR5001 to LR5004), `game theory` (HE3032).
- **Mostly wrong results:** `ai` matches 61 titles because of substrings ("p**ai**nting", "sust**ai**nability"); 14 are about AI.
- **Found in descriptions but barely in titles:** `python` (1 title, 21 descriptions), `banking` (1, 18), `cyber` (1, 10), `deep learning` (2, 14), `business` (15, 102).

`mod_searched` does not record the result count, so a true zero-result rate is not measurable yet (unverified beyond this offline check). Phase 0 adds it.

### Search demand from Google

- Module pages are 71% of pageviews (11.1k users in 30 days). Google brings 12.3k users, direct 10.8k (from the brief).
- Only 8.6% of the 17.5k module-page visitors also open `/timetable` (from the brief).
- BDE articles, last 30 days, sessions and onward clicks to `/mods` or `/timetable` in the same session:

| Article | Sessions | Went on to modules or timetable | Reached timetable |
| --- | --- | --- | --- |
| `/articles/complete-ntu-bde-list` | 1,380 | 37.9% | 144 |
| `/articles/most-popular-bdes-at-ntu` | 295 | 23.7% | 42 |
| `/articles/easy-bde-at-ntu` | 289 | 26.3% | 67 |
| `/articles/what-is-a-bde-at-ntu` | 108 | 22.2% | 6 |
| `/articles/language-bde-at-ntu` | 70 | 31.4% | 8 |

- The navbar "BDEs" link (`/mods?moduleType=GLOAD`) was opened by 313 users in 30 days, against 3,524 users of `/mods`.
- Search Console is not connected to this project, so actual queries, impressions and positions for "NTU BDE", "easy BDE NTU" and similar are **unverified**. A web search for "NTU BDE list 2026" returned NTU Dean's List pages, which suggests the term is ambiguous for generic engines but says nothing reliable about Google. Connecting Search Console is a prerequisite for measuring Phase 1.

### Timing

Weekly users peaked at 15.7k (week of 3 August) and 15.6k (week of 17 August, add/drop in teaching week 2), with 10.1k in mid-October. `content/articles/ntu-stars-guide.md` says Semester 2 registration is in December 2026, and teaching starts on 11 January 2027 (`src/data/api/calendar.json`). Today is 4 December, so the realistic windows are:

- **Before STARS (days):** only small, low-risk search fixes.
- **Before add/drop (by about 8 January 2027):** `/bde` and its first sub-pages.
- **Before AY2027 Semester 1 registration (late July 2027):** description search, intent parsing, topic pages and the first ratings.

### What the data already supports

From `src/data/api/metadata/2026_2.json`, `indexes/2026_2.json` and `exams/2026_2.json`:

| Label | Source | Semester 2 count | Honest wording |
| --- | --- | --- | --- |
| BDE | `searchKeys` containing `GLOAD` | 872 tagged | See the caveat below |
| No exam in the timetable | Code absent from `exams/{sem}.json` | 595 of 872 BDEs (Semester 1: 687 of 842) | "No exam in the official exam timetable" |
| No prerequisites | `prerequisite` absent | 354 BDEs | "No prerequisites listed" |
| Pass/Fail | `gradeType` | 16 modules, 1 BDE (PS5886) | "Graded Pass/Fail" |
| AU | `au` | 690 BDEs at 3 AU, 156 at 4 AU | As is |
| Language | Title or code prefix | 84 language BDEs by title | "Language" |
| Evening classes | Index slots all start at 18:00 or later | 70 BDEs with such an index | "Has an evening-only index" |
| One day a week | All of an index's slots on one day | 657 BDEs with such an index | "Can fit in one day" |
| Fully online | Every slot of an index has venue `ONLINE` or day 0 | 14 modules | See the caveat below |
| Restrictions | `notAvailableToProgramme`, `mutuallyExclusiveWith` | 302 and 352 BDEs | Shown, never hidden |
| Topic | `description` | 984 of 1,150 modules have one | Used for search, not as a label |

Caveats that must be settled before anything is labelled:

- **What counts as a BDE.** 872 modules carry `GLOAD`, but 39 of them also have `notOfferedAsBde: "true"`, 38 are NIE `AA*` electives, and `complete-ntu-bde-list.md` says "over 780". Pages and the MCP need one definition, written down in one function.
- **"No exam" is not "no final assessment".** Absence from the exam timetable can mean coursework only, a test in teaching weeks, or an exam scheduled by the school. NTU also revises the timetable during the semester (`scraper/README.md`). The label must name its source, and the page must link to the module's own assessment details.
- **Online venues changed between semesters.** Semester 1 had 75 `ONLINE` slots in 10 modules; Semester 2 has 4,677 in 729 modules. That looks like a change in how the portal reports lectures, not 729 online modules. Do not ship an "online" page until the scraper owner has checked this (unverified).
- **Thin sets.** Pass/Fail has one BDE and fully online has 14 modules. These are sections or filters, not indexable pages.

## 2. Options considered

### 2.1 Search

| Option | How it works | Cost and latency | Fit | Verdict |
| --- | --- | --- | --- | --- |
| A. Fix current matching | Word-boundary match for short queries, alias table (`bde` to the BDE filter, `csl`, `fyp`), "offered in another semester" fallback | None; same client code | Pure change to `filterModules`, shared with MCP | **Do first** |
| B. Keyword over titles and descriptions, with synonyms, client side | Lazily load a search file (title + description for the current semester: about 760 KB raw, 220 KB gzip) on the first non-code query; rank with a small library such as MiniSearch or plain scoring | No server cost; a one-off download | Static and prerender friendly; the same file serves the MCP from `env.ASSETS`, like `modules.json` | **Recommend** |
| C. D1 FTS5 endpoint | `CREATE VIRTUAL TABLE ... USING fts5` in D1 ([D1 SQL statements](https://developers.cloudflare.com/d1/reference/sql-statements)), BM25 ranking behind `/api/search` | One D1 query per debounced search, cacheable by query | Adds an on-demand route and a D1 dependency to the most used interaction; harder to run in dev without seeding | Hold. Only worth it if the client file grows too large |
| D. Vectorize + Workers AI embeddings | Embed each module at build; embed the query at request time; nearest neighbours | Cheap at our size. About 1,150 vectors at 384 dimensions fit the Free plan ([Vectorize pricing](https://developers.cloudflare.com/vectorize/platform/pricing/)); a small embedding model costs cents per million tokens ([Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)). Adds a network round trip per query (latency unverified) | Needs an on-demand route, a build step that writes vectors, and query logging on the server. Results are hard to explain ("why is this here?") | Phase 3, as a fallback for queries B cannot answer, if the logs justify it |
| E. Client-side embeddings | Run an embedding model in the browser | Tens of MB of model download | Poor on phones, which are much of our traffic | Reject |
| F. LLM query rewriting | Send the query to a model that returns filters | Per-query model cost, latency, abuse surface with no sign-in | Overkill for a vocabulary this small | Reject for now; a rule-based parser covers the common phrases |

**Intent parsing** sits in front of B: a pure function that turns recognised phrases into the existing filter parameters and leaves the rest as keywords. For example "easy bde with no exam on friday" becomes `moduleType=GLOAD`, `exam=none`, `moduleDay` excluding Friday, plus a note that "easy" is not something we can measure. The vocabulary comes from the search log (section 1). It lives in `src/lib/` so `/mods`, the landing pages, `search_modules` and WebMCP use the same code, like `searchModuleList` does today.

### 2.2 Landing pages

| Option | Pros | Cons |
| --- | --- | --- |
| A. Keep filters only, improve articles | No new templates | Filter URLs are canonicalised to `/mods`, so they never rank; articles go stale every semester |
| B. Index filter combinations | Many pages for little work | Thin and duplicate content at scale, crawl waste, cannibalisation with articles |
| C. **A fixed, curated set of prerendered pages** | Each page has a reason to exist, its own copy and live data; easy to audit | Copy to write and keep current; needs a demand threshold |

**Recommend C.** A page is built only when it has (1) evidence of demand from search logs or Search Console, (2) at least about 8 current modules, and (3) an introduction that says something the list does not. Everything else stays a filter.

**URLs.** `/mods/<word>` cannot be used: `src/astro/middleware.ts` treats any alphanumeric segment under `/mods/` as a module code and uppercases it. Proposed:

- `/bde`, `/bde/languages`, `/bde/sports`, `/bde/no-exam`
- `/topics/ai`, `/topics/sustainability`, `/topics/film` (Phase 2)

No semester in the URL. The title and data say "AY2026/27 Semester 2" and change at build, so links and rankings carry over each semester.

**Relationship with the articles.** `complete-ntu-bde-list` is our strongest BDE page (about 1.15k users a month). `/bde` and the article would target overlapping queries. Proposed split: `/bde` is the live tool ("which BDEs run this semester, filterable"), the article is the guide ("how BDE categories work, with examples"). They link to each other at the top. Folding the article into `/bde` with a 301 is possible later but risky during registration, so it is an open question, not part of this plan.

### 2.3 Subjective labels ("low effort", "fun")

| Source | Access and terms | Quality | Verdict |
| --- | --- | --- | --- |
| r/NTU | Reddit's Data API is free for personal, moderator and non-commercial research use, with a separate agreement for commercial use, and its stated research expectation is not to distribute data or derivatives ([summary](https://www.activepieces.com/blog/reddit-api-access-in-2026-how-to-get-started), [Reddit moderator post, 2023](https://reddit.rtrace.io/r/modnews/comments/13wshdp/comment/jmd7ozn/?context=3); primary terms not re-read, unverified). A public label derived from Reddit threads is a derivative | Threads ask "which BDE is least time consuming?" and get a handful of anecdotes; most modules have none | Reject as a data source. Fine as editorial research for articles, paraphrased and never copied |
| Telegram groups and summaries | Mostly private groups; no API terms that cover republishing; no consent from authors | Unknown provenance, cannot be refreshed | Reject |
| Other NTU review sites | None found with module-level reviews (searches returned NTU's private Student Feedback on Teaching and university-level review sites) | Not applicable | Not available |
| Existing NTUMods articles | Our own text | Curated, but a few dozen modules and dated by semester | Keep as editorial picks on landing pages, clearly marked as picks |
| Objective proxies | Our data | Real, but "no exam" is not "easy" | Show as facts, never call them "easy" |
| **Our own ratings on module pages** | First party; we set the terms | Sparse at first; biased towards strong opinions; needs abuse controls | **Recommend**, with thresholds |

NUSMods is the obvious peer: it has long had community reviews on module pages through Disqus, and even there reviews are sparse for most modules ([background](https://en.everybodywiki.com/NUSMods), [student review site noting few reviews](https://clementyung.github.io/resources/module-reviews/); current NUSMods behaviour unverified). Free-text reviews bring moderation work a one-person project cannot carry.

**Proposed ratings design.** On a module page, below the workload table, ask students who took it three questions with fixed answers: weekly workload (1 to 5), how much they enjoyed it (1 to 5), and which semester they took it. No free text, no account. One response per browser per module per semester, protected by Cloudflare Turnstile and the existing rate-limit bindings. Stored in a new D1 table, aggregated at build or on demand. Shown only once a module has at least 10 responses (threshold to confirm), as a distribution with the count ("Workload: mostly 2 of 5, 23 responses"), never as a single badge. The privacy policy and [markdown.md](../markdown.md) ("no public comments or other user submissions") need updating. Exams for Semester 1 ended on 4 December, so the best moment to ask about Semester 1 modules is now to January; see open questions.

## 3. Recommendation and phased plan

Phases order the work and are built together. Ratings (Phase 3) and the vector search fallback are out of scope for this build; see section 6.

### Phase 0: search fixes

- In `filterModules`: match queries of three letters or fewer on word starts, not substrings, so "ai" stops matching "painting".
- Small alias table: `bde` and `ue` apply the category filter and show a chip saying so; `csl`, `fyp`, `cc` map to the right codes or titles.
- When a term finds nothing this semester but matches other semesters, the empty state says "Not offered in Semester 2. Last offered in AY2026/27 Semester 1" with a link that turns `currentOnly` off. Reuse `ModsEmptyCard`.
- Add `result_count` and `matched_by` to `mod_searched` (no new event), so zero results become measurable during STARS.

### Phase 1: `/bde`, sub-pages and labels

- One `isBde()` definition (excluding `notOfferedAsBde`), used by pages, `deriveCategories` callers and the MCP.
- `/bde`: prerendered, data from `src/data/api` at build. Intro, counts, quick filters, the list with "Add to timetable" and favourite, links to the BDE guides.
- Sub-pages that pass the threshold: `/bde/languages` (537 searchers, 84 modules), `/bde/sports` (235 searchers), `/bde/no-exam` (568 modules once `notOfferedAsBde` is excluded, demand shown by the easy-BDE article). Each has its own intro and FAQ.
- Objective label chips on module cards and module pages: "No exam in the official timetable", "No prerequisites listed", "Graded Pass/Fail", AU. Each chip explains its source in a tooltip.
- SEO: own canonical per page; `CollectionPage` with `ItemList` and `BreadcrumbList` (both helpers exist in `src/lib/json-ld.ts`); add to `scripts/build-sitemap.mts`; navbar "BDEs" points to `/bde`; BDE articles link to the matching sub-page; module pages of BDEs link back to `/bde` (extend `src/lib/module-meta.ts`, which already adds BDE article links).
- AX: Markdown renderer registered in `scripts/markdown/pages.mjs`; entries in `src/lib/llms-content.ts`; `/.well-known/search` picks the pages up from the sitemap. Add optional `noExam` and `noPrerequisites` inputs to `search_modules` in `src/lib/webmcp/definitions.ts`, handled in `searchModuleList`, so the MCP and WebMCP answer "BDEs with no exam" directly.
- Owner action, outside the build: connect Google Search Console to get a baseline.

### Phase 2: topic search and topic pages

- Description search file built by `scripts/build-static-data.mts` (separate from `modules.json`, which the MCP keeps in memory; [mcp.md](../mcp.md), Memory), lazily loaded on the first non-code query, with a hand-kept synonym list seeded from the search log (ai, artificial intelligence, machine learning; film, cinema; psych, psychology).
- Intent parser as described in 2.1, shown to the student as removable filter chips so the interpretation is visible and correctable.
- `/topics/*` pages for the strongest topics (AI, sustainability, film and media, finance), each a reviewed keyword rule over titles and descriptions, with a manual include and exclude list.
- `search_modules` searches descriptions too; its description is updated.

### Phase 3: ratings and semantic fallback (deferred)

- Collect anonymous ratings (design in 2.3) and display distributions where the threshold is met.
- If more than about 10% of non-code searches still end with no click after Phase 2, try Vectorize as a fallback behind an on-demand route, logged in the same way.

### How we measure success

Baseline from section 1; targets to agree.

| Goal | Metric | Baseline | Target |
| --- | --- | --- | --- |
| Topic searches work | Non-code search sessions that view a module | 51.1% | At least 58% (parity with code searches) |
| | Non-code search sessions that add a module | 13.8% | At least 18% |
| | Non-code searches with zero results | Not measured | Below 5% |
| Landing pages are found | Organic users on `/bde*` and `/topics/*` | 0 | Search Console impressions and clicks growing semester on semester |
| Landing pages lead to planning | Landing sessions that add a module to the timetable | Not measured | Above the 8.6% module-page-to-timetable rate |
| Articles hand off better | BDE article sessions that go on to modules | 23.7% to 37.9% | Up 5 points |
| Ratings are viable | Modules over the response threshold | 0 | 100 modules by AY2027 Semester 1 registration |

Events to add to `src/lib/analytics-events.ts` (no personal data in properties, per [src/README.md](../../src/README.md#analytics)):

| Event | Properties | Phase |
| --- | --- | --- |
| (extend `mod_searched`) | `result_count`, `matched_by` (`code`, `title`, `description`, `alias`), `parsed_filters` | 0 |
| `mod_search_result_clicked` | `search_term`, `position`, `code`, `matched_by` | 0 |
| `mod_search_widened` | `search_term`, from the "not offered this semester" link | 0 |
| `landing_page_filter_changed` | `page`, `filter`, `value` | 1 |
| `landing_page_module_clicked` | `page`, `code`, `position` | 1 |
| `landing_page_module_added` | `page`, `code` (or a `source` property on `module_added`) | 1 |
| `mod_search_intent_removed` | `chip`, when a student removes a parsed filter | 2 |
| `module_rated` | `code`, `semester` (scores stay in D1, not PostHog) | 2 |

The MCP keeps its rule of never logging arguments ([mcp.md](../mcp.md)), so agent search quality is judged from tool status counts and manual tests, not query logs.

## 4. Sketches

### `/bde` (desktop, `md` browse width)

```
NTUMods   Timetable  Modules  Exams  Articles  More
---------------------------------------------------------------------
BROWSE MODULES                                       (Header eyebrow)
BDEs for AY2026/27 Semester 2                          (Header title)
833 broadening and deepening electives running this semester.
Check your programme's restrictions before you register.  (subtitle)

[ Search BDEs                                            ]
( Languages 84 ) ( Sports ) ( No exam 568 ) ( No prerequisites )
( 3 AU ) ( 4 AU ) ( Evening classes ) ( One day a week )  Free on [Days v]

Popular starting points                            (SectionHeading)
+----------------------+ +----------------------+ +----------------------+
| Languages            | | Sports               | | No exam in timetable |
| Japanese, Korean,    | | Badminton, tennis,   | | Coursework or tests  |
| French and more      | | pilates and more     | | in teaching weeks    |
| 84 modules        -> | | 31 modules        -> | | 568 modules       -> |
+----------------------+ +----------------------+ +----------------------+

833 modules                              Sort [Code v]  Group [None v]
+-------------------------------------------------------------------+
| LK5001  Korean Language Level 1                     3 AU   ♡  [+] |
| School of Humanities  ·  No prerequisites  ·  No exam in timetable |
| Not available to: ...                                    (12px)   |
+-------------------------------------------------------------------+
| ...                                                               |
                          [ Show more ]

New to BDEs?                                      (SectionHeading)
- What is a BDE at NTU                -> 
- NTU BDE list by category (guide)    ->
- How to bid for a BDE                ->

Questions                                         (FAQ, FAQPage JSON-LD)
> Does "no exam" mean no final assessment?
> How many BDEs do I need?
Data from NTU's class schedule and exam timetable, updated <date>.
```

Notes: `Header`, `SectionHeading`, `cardVariants({ interactive: true })` with `CardCta`, chips as `ToggleGroup` items on `muted` with no border, the sort and group controls are the existing shadcn `Select` (no native selects), `[+]` is `mods-add-to-timetable-button.tsx`, `♡` is `mods-favourite-button.tsx`. Counts are from Semester 2 data with `notOfferedAsBde` excluded; the sports count is illustrative. On phones the chips scroll horizontally in one row and the three cards stack.

### Search results on `/mods` with an interpreted query

```
[ easy bde with no exam on friday                              x ]
Showing BDEs with no exam in the timetable and no Friday classes.
( BDE x ) ( No exam x ) ( Not on Friday x )     Clear all
"Easy" is not something we can measure yet. See how students
judge workload in Easy BDEs at NTU ->                      (12px)

491 modules
+-------------------------------------------------------------------+
| DP2001  Digital Photography                         3 AU   ♡  [+] |
| Matched: description mentions "presentation"         (12px, grey) |
+-------------------------------------------------------------------+
```

```
[ astronomy                                                      x ]
+-------------------------------------------------------------------+
|  No modules match "astronomy" in Semester 2.                      |
|  SP0051 Astronomy was last offered in AY2026/27 Semester 1.       |
|  [ Show modules from all semesters ]                              |
+-------------------------------------------------------------------+
```

## 5. Risks

- **Mislabelling during registration.** A wrong "no exam" label can cost a student a grade. Mitigation: exact wording, a source tooltip, and no new labels in Phase 0.
- **BDE definition drift.** Three different counts exist today (872 tagged, 833 after excluding `notOfferedAsBde`, "over 780" in the article). Mitigation: one function and a test.
- **Cannibalisation.** `/bde` may compete with `complete-ntu-bde-list` for the same queries. Mitigation: distinct intents, cross-links, and watch Search Console for both URLs for a month.
- **Thin and stale pages.** Mitigation: the threshold rule, no semester in URLs, data rebuilt with every deploy, and the sitemap's dates from data.
- **Online data quirk.** Semester 2 shows 729 modules with `ONLINE` slots against 10 in Semester 1. Investigate before any online label.
- **Ratings abuse and bias.** Course reps or friends can push a score, and only motivated students answer. Mitigation: Turnstile, one per browser per module per semester, distributions with counts, a high threshold, and the kill-switch pattern from the MCP (a secret that hides ratings without a build).
- **Third-party content.** Never copy Reddit, Telegram or review text. Articles may cite and paraphrase.
- **Workers memory for MCP.** Descriptions add about 0.8 MB raw per semester to anything the MCP holds; keep them in a separate file loaded only for non-code queries.
- **Measurement gaps.** No Search Console yet; `mod_searched` counts keystroke prefixes; PostHog data starts in mid-2026, so there is no Semester 2 registration baseline from last year.

## 6. Decisions and open questions

Decided on 4 December 2026:

- **Scope:** Phases 0 to 2 are built in one session. Ratings and the Vectorize fallback are deferred.
- **BDE definition:** a module is a BDE when its programme keys contain `GLOAD` and `notOfferedAsBde` is not set (833 in Semester 2). NIE `AA*` electives stay and show their restriction. This applies to `/bde`, the `/mods` BDE filter, the navbar count and the MCP. The raw `categories` field in `modules.json` is unchanged.
- **URLs:** `/bde`, `/bde/<slug>` and `/topics/<slug>`.
- **Articles:** `complete-ntu-bde-list` stays as the guide and cross-links with `/bde`; no redirect.

Still open:

1. **Subjective words.** When ratings are built, is "Workload: mostly 2 of 5" acceptable, or should the site avoid any "easy" framing even when ratings back it?
2. **Search Console.** Connect it (and export or share the data) so `/bde` and `/topics` have a baseline.
3. **Online.** Check the Semester 2 `ONLINE` venue change in the scraper output before any online label or page.
4. **Later merge.** Revisit folding `complete-ntu-bde-list` into `/bde` once Search Console shows how the two rank.

## Sources

- Repository files cited inline; data from `src/data/api` for AY2026/27 Semesters 1 and 2.
- PostHog project 442406, queried 4 December 2026 (`mod_searched`, `module_viewed`, `module_added`, `$pageview`).
- Cloudflare: [D1 SQL statements (FTS5)](https://developers.cloudflare.com/d1/reference/sql-statements), [Vectorize pricing](https://developers.cloudflare.com/vectorize/platform/pricing/), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).
- Reddit API access: [Activepieces guide (2026)](https://www.activepieces.com/blog/reddit-api-access-in-2026-how-to-get-started), [Reddit moderator announcement (2023, mirror)](https://reddit.rtrace.io/r/modnews/comments/13wshdp/comment/jmd7ozn/?context=3). Reddit's primary Data API Terms were not re-read for this draft.
- Peers: [NUSMods background](https://en.everybodywiki.com/NUSMods), [NUS module reviews collection](https://clementyung.github.io/resources/module-reviews/). NTU's own [Student Feedback on Teaching](https://www.ntu.edu.sg/education/inspire/CTLP/teaching-and-learning-resources/reflecting-on-your-teaching/student-feedback-on-teaching-(students)) is private.

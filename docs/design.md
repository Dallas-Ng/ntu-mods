# Design rules

Part of [NTUMods](../README.md). Read this before changing anything visible. Every rule here was applied across the site; breaking one brings back an inconsistency someone already fixed. If a rule does not fit your case, change the rule here in the same change and say why, rather than working around it in one file.

Exempt everywhere unless a rule says otherwise: the timetable grid (and its miniature previews in settings and on `/tools`), the campus map (including the map guide's copies of map controls), the landing page's illustrations and display headings, and brand logos in `brand-icons.tsx`. They have fixed space or their own interaction model.

Mechanical bans are enforced by [design-rules.test.ts](../tests/policy/design-rules.test.ts) and [.oxlintrc.json](../.oxlintrc.json): `text-[Npx]`, `size-3.5`, `placeholder:text-*`, `font-feature-settings`, `text-foreground/*`, lift/scale hovers, raw Tailwind palette colours, `ExternalLink`, and `window.confirm`/`alert`. The prose below covers what lint cannot judge.

## Use the shared piece

Never copy a shared piece's classes into a page. If it cannot do what you need, add a variant or prop to it.

| Need                              | Use                                                                                                                      | Not                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| Page title                        | `Header` (`title`, `subtitle`, `eyebrow`)                                                                                | Your own `<h1>`                          |
| Section / sub-section heading     | `SectionHeading` (h2), `SectionHeading as="h3"`                                                                          | `<h2 className="text-xl …">`             |
| Link in text or a list            | `TextLink` (`default`, `muted`, `action`, `subtle`)                                                                      | `<a className="underline …">`            |
| Button that reads as a link       | `textLinkVariants()` on the `<button>`                                                                                   | Copied link classes                      |
| Link that looks like a button     | `buttonVariants()` on the `<a>` (`xl` for the landing page)                                                              | `bg-primary h-12 rounded-md …`           |
| Card                              | `cardVariants()`; `cardVariants({ interactive: true })` if clickable                                                     | `bg-muted hover:bg-accent rounded-2xl …` |
| White button on a grey card       | `controlOnCard`                                                                                                          | `bg-background hover:bg-accent`          |
| "Read the guide" at a card's foot | `CardCta` (parent needs `group`)                                                                                         | Text plus a typed arrow                  |
| Go-to arrow                       | `LinkArrow`, or `TextLink arrow`                                                                                         | `→`, `›`, a bare `ArrowRight`            |
| Link that leaves the site         | `ExternalLinkIcon`                                                                                                       | `ExternalLink`, `↗`                      |
| Inline code                       | `InlineCode` (articles and dev docs get it from CSS)                                                                     | `<code className="bg-muted …">`          |
| Technical term with a short tip   | `Term` (`id` from `DEV_GLOSSARY`, optional `label` or slot)                                                              | `title` or a new tooltip                 |
| Copy to clipboard                 | `CopyButton` (`label` for "Copy"/"Copied")                                                                               | Your own clipboard state                 |
| Dialog                            | `ResponsiveModal` with `modal-parts` (`ModalSection`, `ModalFooter`…)                                                    | Raw `Dialog` or `Drawer`                 |
| Ask before an irreversible action | `ConfirmDialog` (WebMCP tools excepted, see below)                                                                       | `window.confirm()`, `alert()`            |
| Notice on a page                  | `Alert` (`warning`, `destructive`); `role="note"` if not urgent                                                          | A coloured `div`                         |
| Note inside a dialog              | `ModalNote` (`danger` for errors)                                                                                        | A coloured `p`                           |
| "New" pill or unseen count        | `NewBadge` (`sm`, `md`, `lg`)                                                                                            | `bg-yellow-400 rounded-full …`           |
| "On this page" nav                | `ArticleToc` + `MobileSectionDropdown`                                                                                   | A new table of contents                  |
| Section nav on phones             | `SideNavDrawer`                                                                                                          | `<details>` or a floating button         |
| Side nav link styles              | `sideNavLabel`, `sideNavItem` from `ui/side-nav.ts`                                                                      | Your own active state                    |
| Loading placeholder               | `Skeleton` with no colour class                                                                                          | `bg-foreground/10 dark:bg-background`    |
| Objective module label            | `ModuleLabelChips` (`src/components/mods/module-label-chips.tsx`), with `MODULE_LABELS` as the only source of label text | Your own label text or chip              |
| Segmented tabs for sibling pages  | `ChangelogTabs` (link-styled tabs matching `TabsList`)                                                                   | Copying `TabsList` styles onto links     |

All of these live in `src/components/ui/` except `Header` and `SectionHeading` (`components/header.tsx`), `NewBadge` (`components/new-dot.tsx`), `ArticleToc` (`components/articles/article-toc.tsx`), `ChangelogTabs` (`components/changelog/changelog-tabs.tsx`) and `Term` (`astro/components/Term.astro`). React components render fine in `.astro` files without a `client:` directive; pass `className`, not `class`, and never pass JSX as a prop from Astro (it arrives as an object and breaks the render).

## Type

Five sizes, each with one job:

| Size             | Use                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| 30px `text-3xl`  | Page title, through `Header` only                                                                |
| 20px `text-xl`   | Section heading (`SectionHeading`)                                                               |
| 16px `text-base` | Sub-heading and card title (`SectionHeading as="h3"`), the line under a page title, article text |
| 14px `text-sm`   | Default: body text, descriptions, buttons, navigation, table cells, form labels                  |
| 12px `text-xs`   | Secondary details only: hints under a field, captions, dates, counts, small uppercase labels     |

- Inline code is a step smaller than the text around it (`0.875em`, set once in `globals.css` for the developer docs and `InlineCode`, so it scales inside headings) because the system monospace font reads larger than Inter at the same size. Code blocks in the developer docs use `--text-dev-code` (`13px` / `0.8125rem` in `globals.css`) to balance readability with `14px` Inter body text. Do not give a `<code>` its own `text-sm`.
- No other sizes and no `text-[13px]`. The only off-scale exception outside the exempt areas is `NewBadge`'s 10px `sm` size. A grey description is 14px; a hint or footnote is 12px. Fonts are committed subsets ([fonts.md](fonts.md)): weights 400, 500, 600 or 700 and `tabular-nums` as the only OpenType feature; another weight, `font-feature-settings` or `font-variation-settings` needs the font script changed first. Inputs, textareas and the command search are 16px on phones (iOS Safari zooms into anything smaller) and 14px from `md`; the placeholder always matches the typed text.

## Colour

Two text colours:

- `text-foreground` (black, white in dark mode): what people read. Headings, body text, FAQ answers, legal text, values, labels, the active nav item. `text-muted-foreground` (grey): what supports it. The line under a title, card descriptions, hints, captions, dates, counts, inactive nav items, icons.

No in-between shades (`text-foreground/70`). Text on a tint is black or the tint's own colour. Every text pair in `globals.css` is at least 4.5:1; check a new token pair before adding it.

Surfaces are fixed tokens:

| Token                                                            | Use                                         |
| ---------------------------------------------------------------- | ------------------------------------------- |
| `background`                                                     | The page                                    |
| `muted`                                                          | Cards, inline code, chips                   |
| `accent`                                                         | Hover and pressed                           |
| `card` / `popover`                                               | Things that float: dialogs, menus, popovers |
| `primary-subtle`                                                 | Blue callouts, active and selected items    |
| `yellow-400` with black text                                     | The announcement banner and `NewBadge`      |
| `success`, `warning`, `destructive` (each with a `-subtle` fill) | Status: alerts, changelog tags, API status  |

- No opacity tints (`bg-muted/50`, `bg-primary/10`). The exceptions are see-through glass (navbar, docs bar, the floating "On this page" button, dialog backdrop), `Skeleton`'s translucent `bg-foreground/10`, the darker hover of solid buttons (`hover:bg-primary/90`), and the hover of the announcement banner's dismiss button (`hover:bg-black/10`).
- No raw Tailwind palette colours (`emerald-500`, `slate-200`). Exceptions include the exempt areas, `yellow-400` with black text for `NewBadge` and the announcement banner, and `rose-500` for the favourite heart. Light and dark mode both have to work; the theme is class-based (`localStorage.theme`), not the system setting.

## Borders

Borders mean something. Use them for tables (always), form controls and the `outline` button, floating layers (dialogs, menus, popovers, sticky bars, the consent banner), dashed drop zones and empty placeholders, and keyboard keys (`kbd`). Everything else (cards, chips, inline code, callouts, alerts, tags, option tiles, the `secondary` button) has no border and is told apart by its fill. Dividers between rows or sections are fine.

## Shape and spacing

Cards are `rounded-2xl`, set by `cardVariants`. Big section panels may use `rounded-3xl` and small inner tiles `rounded-lg`; nothing else overrides it. Card padding is the caller's choice (`p-4` or `p-5` for most). Page widths: full for the apps (timetable, mods, map), `md` for the `/cmd` dashboard and browse pages (articles, exams, tools, FAQ, links, changelog, sitemap), `sm` for reading pages (feedback, privacy, terms). Top-level page sections are `space-y-8` apart. Developer docs use `DevDocsLayout`: a 12rem nav, a centred content column capped at 48rem, and a 14rem "On this page" column from `xl`.

## Loading placeholders

A skeleton is the loaded element's box with its content greyed out, so nothing moves when the data arrives:

- Same outer box, padding and gaps as the real element, at every breakpoint. Phone rows that stack (the module list row) stack in the skeleton too. One block per line of text, inside a wrapper of that line's height (16px for `text-xs`, 20px for `text-sm`, 22px for a `leading-snug` title), so each block sits where its line lands. Reserve what the element will have: its action buttons, chips, a group heading, a detail line.
- Something sized by its text (a pill, a count, "Updated 4 min ago") is a `Skeleton` around the same text made invisible, the typical value, not a fixed width. A list holds as many placeholders as the server prerenders, and at least a screen of height while loading, so the sections below stay out of view instead of being pushed down. Where the loaded size depends on the person's own data, remember the last drawn size and apply it before first paint: the timetable grid does this (`useRememberGridHeight`, `TimetableGridHeight.astro`). Floating placeholders (the map's) stand in for the controls that will be there, at their real positions.

## Icons

Lucide only, stroke 2, sized by context:

| Size     | Use                                                          |
| -------- | ------------------------------------------------------------ |
| `size-3` | Beside 12px text                                             |
| `size-4` | Default: beside 14px text, buttons, menus, icon-only buttons |
| `size-5` | Leading icon of a card, panel or empty state                 |
| `size-6` | Drop zones and landing display only                          |

- No `size-3.5`; pick 3 or 4 by the text beside it. Icon-only buttons show a grey icon that turns black on hover; a state colour (blue for in your timetable, red for a favourite) replaces the grey. A toggle whose state the icon itself shows (the registered module's eye-off) keeps the black on-colour while active.
- Arrows by meaning: `LinkArrow` to go somewhere, `ChevronRight` to open a row in a list, `ExternalLinkIcon` to leave the site, `ChevronDown` to expand. Never a typed arrow. No hand-drawn copies of lucide icons; import the component (it works in `.astro` too).

## Hover, focus and cursor

One hover signal per element:

- Surfaces (cards, rows, menu items, chips, option tiles, icon buttons): background to `accent`. The text inside does not change colour. White controls on a grey surface (`controlOnCard`): stay white, content turns black, a shadow appears. The accent fill is the card's own hover colour, so it would make them vanish. Text-only links (`TextLink`): grey text goes black, black text goes blue, inline links dim. Solid buttons: a slightly darker fill. The GitHub stars button uses the foreground colour in dark mode, with a slightly darker hover, so it stands out.
- No lift, scale, opacity or border-colour hovers. A go-to arrow may nudge (`LinkArrow` does this). A tile whose fill is the thing being previewed (the six class boxes in Appearance, under granular control) shows a `ring` on hover instead of an accent fill, since an accent fill would hide the preview. Miniature tool previews (`src/components/tools/tool-previews.tsx`) may animate inner elements on card hover using composite-only `transform` and `opacity`.

Focus and cursor: clickable cards get the shared focus ring from `cardVariants({ interactive: true })`; buttons get it from `Button`. Every enabled `button`, `[role="button"]`, `summary` and link gets the pointer from `globals.css`; do not add `cursor-pointer` to them, and never to anything that is not clickable. Menu items, options and labels still need it. A clickable element that cannot be a `<button>` (it holds another button) gets `role="button"`, `tabIndex={0}` and Enter/Space handling. A clickable icon is a `<button>` with an `aria-label`, never a `<div onClick>`.

## Dialogs, drawers and side navs

- The one `window.confirm()` left is `confirmWithUser` in `lib/webmcp/handlers.ts`: an assistant's tool call needs a synchronous yes or no from the person before it changes their plans, which a React dialog cannot give. `ResponsiveModal` is a dialog on desktop and a bottom drawer on phones; `nested` (the default) is for modals opened from inside another drawer, and `nested={false}` is for one opened from the page.
- Tapping the dimmed backdrop closes every drawer (it is a `Drawer.Close`), and opening one moves focus to its panel. Keep both in `ui/drawer.tsx`. A drawer that must not close on a tap (`dismissible={false}`) needs that close guarded there first. Phone side navs use `SideNavDrawer`: `side="left"` is a bar naming the current page that opens the section nav; `side="right"` is the square "On this page" button. Where a page has both, put them in one sticky row (`floating={false}`) so they never overlap; `desktopFrom` says from which width the desktop nav replaces them.
- The docs layout builds "On this page" from each page's `h2`s with an `id` (`lib/html-headings.ts`), so a docs section heading needs an `id` and a `HeadingAnchor`. It hides "On this page" on desktop and phones until a page has at least two `h2` headings. Below the title it shows compact breadcrumbs (`data-doc-chrome`) when there is more than one crumb, except on `/developers`, and the section name truncates first while the page name stays whole. The foot of the main column carries Previous and Next links from the same nav order (`data-doc-chrome`).
- Nested developer docs nav items: the parent stays a real page link, and a `ChevronDown` button inside the right end of the same pill toggles its child list (rotated 180deg when open, animated over `200ms` with `--ease-out-strong` via a CSS grid-row and opacity transition, instant under `prefers-reduced-motion`). The button has no fill or hover background, only the grey-to-black icon colour, so the row reads as one item. A group starts open when it contains the current page and is closed otherwise.

## Festive art

Art for Christmas (21 to 27 December) and New Year (28 December to 3 January, Singapore time) sits only in empty space: scattered down the side gutters, from the top to the footer, when they are at least 64px wide (a full-width page puts `data-content-edge` on the parent of its text column) and over the navbar logo. It uses the timetable class blocks and class-type colours, so it follows the palette in Appearance. It never takes a click, moves the layout or reaches screen readers. It loads once the page is idle, pops in once per visit, then drifts only while the page scrolls (it stays still in browsers without `ScrollTimeline`); reduced motion turns both off. Fireworks and the year are drawn at half strength so they do not compete with the page. Dates live in `lib/festive.ts` and drawings in `astro/lib/festive-scene.ts`; add `#festive-christmas` or `#festive-new-year` to any page URL and reload to preview it.

## Layering

| Layer   | What                                                 |
| ------- | ---------------------------------------------------- |
| `z-60`  | The iOS toolbar tint strip (`.toolbar-edge`)         |
| `z-50`  | Dialogs, drawers, popovers and their backdrops       |
| `z-20`  | The floating "On this page" button                   |
| `z-10`  | The navbar                                           |
| `z-[5]` | The sticky docs bar (it must slide under the navbar) |

A component that uses `z-index` inside itself creates its own stacking context (`isolate`, as `CodeBlock` does), so its layers cannot rise above the navbar or the sticky bars.

The strip is the only element above dialogs that touches the top edge (toasts are higher, but start 80px down). iOS Safari mostly ignores `theme-color` and takes the status bar and toolbar colour from the topmost solid element at the middle of the top edge of the page. A dimming layer is skipped and pixel-sampled instead, and that sample sticks, so the strip has to sit above the scrim. Its colour is the page background mixed with any open scrim, all in `globals.css`, and it has to stay opaque: a translucent strip is pixel-sampled instead. It reads the page colour only, never the banner, so the toolbar does not change colour as the banner scrolls away. The scrim has to switch in the same frame as the strip: Safari samples the strip once per change, so a scrim fade leaves the toolbar on the old colour until the fade ends. That is why the drawer and dialog overlays have no fade. It is shown on iOS only (`@supports not (-webkit-touch-callout: none)` hides it elsewhere), because on other browsers it is a visible 5px band over the top of the page. On iOS the announcement banner gets a 5px top margin so the strip does not cover its top padding. Mount it once in `BaseLayout`; a modal `<dialog>` needs its own copy inside it, because the top layer paints above everything (the article lightbox does this, and gives up 5px at the top of the image for it). Do not put a transparent, full-viewport fixed layer above the strip: Safari samples pixels again and caches a stale colour. Do not put a background or `backdrop-filter` on anything else fixed or sticky at the top edge either: Safari samples those too, so the navbar's glass lives on an absolute child, which it ignores.

## Copy

- Sentence case for every heading, label, button and dialog title. Title Case only for names: article titles, tools ("CGPA Planner"), documents ("Privacy Policy", "Terms of Use"). No em dashes; use a colon, a comma or two sentences.
- Toasts: `toast.success` for a done action in "Thing done" form ("Link copied", "Duplicated to Plan 2"); `toast.error` with "Could not …" or "Something went wrong. Try again later."; `toast.info` for hints ("Add modules to your timetable first"). One sentence has no full stop; two sentences do. Links to official NTU pages are checked live before they are added; do not write a URL from memory. Never call a module "easy" or "fun"; labels state facts and name their source.

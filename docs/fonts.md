# Fonts

Part of [NTUMods](../README.md). Read this before adding a weight, a font feature or a typeface, and before touching `src/assets/fonts/`.

The site has two web fonts: Inter (everything) and Patrick Hand (article thumbnails only). Each is committed as two small subset files made by `python3 scripts/fonts/subset-fonts.py`, run by hand; nothing about fonts runs in `pnpm build`. Extended files exist so characters on no built page today (typed by a user, or added later) still draw in the web font, and no built page downloads an extended file.

## What was removed, and why nothing visible changes

- **Weights 100–300 (Inter):** the lightest face declared is 400 and nothing sets `font-variation-settings`; only the low end of the axis goes.
- **OpenType features `frac`, `numr`, `dnom`, `pnum`, `locl` (Inter) and `frac`, `locl` (Patrick Hand):** off unless CSS asks, and the site only asks for `tabular-nums`; `locl` only has Catalan rules and the site is `lang="en"`. Worth 3.1 KB of the core.
- **Five glyphs outside the old `unicode-range` (U+0300, 0301, 0303, 0309, 0323):** the browser never used them.
- **Named instances, glyph names, legacy name records:** not read by browsers.
- **Hinting:** Google's files had none (no `fpgm`, `prep`, `cvt`, glyph programs); the script keeps it that way. `gasp` (8 bytes) stays.

Kept on purpose: `STAT` (without it WebKit ignores the `wght` axis and draws every weight as 400 while Chromium renders correctly; the script fails if a variable font loses it), the default-on features `calt`, `ccmp`, `kern`, `mark`, `mkmk`, `tnum`, `liga`, the `wght` axis from 400 to 900, and copyright and licence name records. No Reserved Font Name is declared, so no renaming is needed; the script checks and renames automatically if a future source declares one. Everything the old `@font-face` served is still served; a character never in the web font (`→`, `Ā`, CJK) still comes from the system font.

A first-time visitor to text that pairs an extended character with ASCII sees the fallback font for that character until the extended file arrives, and loses kerning or contextual alternates at that boundary by up to a few tenths of a pixel.

### Not done: cutting the weight axis to 400–700

Only 400–700 are ever used, but the top of the axis stays at 900. Cutting it (`axes={"wght": (400, 400, 700)}`) saves 1,216 bytes of the core and 676 of the extended file and changes rendering: the new axis end stores deltas in whole font units, moving glyph edges by up to 2 units in 2048 per em at weights 500, 600 and 700 (never at 400). In Chromium that changed antialiasing on every page (up to 113 of 255 levels on edge pixels in a controlled specimen). Keeping 900 renders pixel-for-pixel like the original; do it only if that is acceptable, and the script then accepts a 2-unit tolerance in its own checks.

## When to rerun

Run `python3 scripts/fonts/subset-fonts.py` when any of these is true, then commit the changed `src/assets/fonts/*` together:

1. `node scripts/fonts/measure.mjs` (after `pnpm build`) lists a page that downloaded an extended file: a character on that page is not in the core. Find it (`python3 scripts/fonts/subset-fonts.py --audit dist/client`; the two the browser draws itself are `…` and `•`), add it to `core_extra` in the script and rerun. `--delay-core 1500` repeats the crawl as a slow connection, which is how the ellipsis case showed up; keep `--concurrency` at 3 or less, since a loaded CPU does the same as a slow connection.
2. A weight outside 400–700, a `font-variation-settings` axis, `font-feature-settings`, or a `font-variant-*` other than `tabular-nums` is added: `frac`, `ss01` and the like are not in the files, so the script's `features` and `axes` must change first.
3. The source fonts in `scripts/fonts/source/` are replaced (a new Inter release, say); they are the exact files Google Fonts served as the `latin` subset.
4. The script itself changes.

`tests/lib/fonts-manifest.test.ts` fails if the committed files and `manifest.json` disagree.

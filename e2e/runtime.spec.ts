/**
 * Runtime errors (runtime.spec.ts)
 *
 * Tests: no console errors or warnings, page errors, failed requests or HTTP
 * 4xx/5xx from our own origin while a page loads and hydrates. Why: hydration
 * and island errors only show with JavaScript on, and users hit them while the
 * static checks still pass. How: opens each page in a real browser context,
 * waits for load plus two frames, and collects the events. Third party hosts
 * are stubbed in fixtures.ts. Needs: `pnpm build`, a running server and a
 * seeded local D1. Sample: representative static pages with distinct client
 * islands plus 1 article, 1 module and 1 semester in dark; light theme on three
 * pages only, since theme is a client-side class toggle.
 */

import { expect, test } from "./fixtures"
import { BASE_URL, pagesUnderTest } from "./lib/urls"

// Known third-party noise; keep this list short and justified.
const IGNORED: RegExp[] = []

// Theme is a client-side class toggle, so light only needs a few
// representative pages (home, a list page, a heavy island).
const LIGHT = new Set(["/", "/mods", "/timetable"])

// Static pages with distinct client islands (plus one plain text page and one
// landing page per template). Every other static page is validated over HTTP in
// pages.spec.ts.
const STATIC_ISLAND_PAGES = new Set([
  "/",
  "/timetable",
  "/mods",
  "/exams",
  "/maps",
  "/calendar",
  "/tools/cgpa-planner",
  "/tools/fgo-optimiser",
  "/articles",
  "/faq",
  "/topics/ai",
  "/bde/languages"
])

const origin = new URL(BASE_URL).origin
// Console/network errors come from the template and its islands, not from
// per-page data, so one sample per dynamic kind plus the island-bearing static
// pages covers every hydrated surface.
const pages = pagesUnderTest(1, { semester: 1 }).filter(
  ({ kind, path }) => kind !== "static" || STATIC_ISLAND_PAGES.has(path)
)
const kinds = [...new Set(pages.map((p) => p.kind))]

// Grouped theme -> kind -> path, so a failure reads
// "Console and network errors > dark > module > /mods/X".
test.describe("Console and network errors", () => {
  for (const theme of ["dark", "light"] as const) {
    test.describe(theme, () => {
      for (const kind of kinds.filter(
        (k) =>
          theme === "dark" ||
          pages.some((p) => p.kind === k && LIGHT.has(p.path))
      )) {
        test.describe(kind, () => {
          for (const ref of pages.filter(
            (p) => p.kind === kind && (theme === "dark" || LIGHT.has(p.path))
          )) {
            test(ref.path, async ({ dark, light }) => {
              const problems: string[] = []
              const page = await (theme === "dark" ? dark : light).newPage()
              page.on("console", (m) => {
                if (m.type() !== "error" && m.type() !== "warning") return
                const where = m.location().url
                problems.push(
                  `console.${m.type()}: ${m.text()}${where ? ` (${where})` : ""}`
                )
              })
              page.on("pageerror", (e) =>
                problems.push(`pageerror: ${e.message}`)
              )
              page.on("requestfailed", (r) => {
                if (r.url().startsWith(origin)) {
                  problems.push(
                    `requestfailed: ${r.url()} ${r.failure()?.errorText}`
                  )
                }
              })
              page.on("response", (r) => {
                if (r.url().startsWith(origin) && r.status() >= 400) {
                  problems.push(`HTTP ${r.status()}: ${r.url()}`)
                }
              })

              await page.goto(new URL(ref.path, BASE_URL).toString())
              // two frames: let hydration effects run and log before reading
              await page.evaluate(
                () =>
                  new Promise((r) =>
                    requestAnimationFrame(() => requestAnimationFrame(r))
                  )
              )
              await page.close()

              expect(
                problems.filter((p) => !IGNORED.some((re) => re.test(p)))
              ).toEqual([])
            })
          }
        })
      }
    })
  }
})

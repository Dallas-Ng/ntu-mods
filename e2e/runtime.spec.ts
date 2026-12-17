/**
 * Runtime errors (runtime.spec.ts)
 *
 * Tests: no console errors or warnings, page errors, failed requests or HTTP
 * 4xx/5xx from our own origin while a page loads and hydrates. Why: hydration
 * and island errors only show with JavaScript on, and users hit them while the
 * static checks still pass. How: opens pages in concurrent tab batches inside a
 * single worker browser context (avoiding multiple Chrome cold boots), waits
 * for load plus two frames, and collects events. Third party hosts are stubbed
 * in fixtures.ts. Needs: `pnpm build`, a running server and a seeded local D1.
 */

import type { BrowserContext } from "@playwright/test"

import { expect, test } from "./fixtures"
import { BASE_URL, pagesUnderTest } from "./lib/urls"

// Known third-party noise; keep this list short and justified.
const IGNORED: RegExp[] = []

// Theme is a client-side class toggle, so light only needs a few
// representative pages (home, a list page, a heavy island).
const LIGHT = ["/", "/mods", "/timetable"]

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

const CONCURRENCY = 5
const origin = new URL(BASE_URL).origin

// Console/network errors come from the template and its islands, not from
// per-page data, so one sample per dynamic kind plus the island-bearing static
// pages covers every hydrated surface.
const darkPaths = pagesUnderTest(1, { semester: 1 })
  .filter(
    ({ kind, path }) => kind !== "static" || STATIC_ISLAND_PAGES.has(path)
  )
  .map((p) => p.path)

async function checkPage(ctx: BrowserContext, path: string): Promise<string[]> {
  const problems: string[] = []
  const page = await ctx.newPage()
  page.on("console", (m) => {
    if (m.type() !== "error" && m.type() !== "warning") return
    const where = m.location().url
    problems.push(
      `${path} console.${m.type()}: ${m.text()}${where ? ` (${where})` : ""}`
    )
  })
  page.on("pageerror", (e) => problems.push(`${path} pageerror: ${e.message}`))
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(origin)) {
      problems.push(
        `${path} requestfailed: ${r.url()} ${r.failure()?.errorText}`
      )
    }
  })
  page.on("response", (r) => {
    if (r.url().startsWith(origin) && r.status() >= 400) {
      problems.push(`${path} HTTP ${r.status()}: ${r.url()}`)
    }
  })

  try {
    await page.goto(new URL(path, BASE_URL).toString())
    // two frames: let hydration effects run and log before reading
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        )
    )
  } finally {
    await page.close()
  }
  return problems.filter((p) => !IGNORED.some((re) => re.test(p)))
}

async function checkBatch(
  ctx: BrowserContext,
  paths: readonly string[]
): Promise<string[]> {
  const all: string[] = []
  for (let i = 0; i < paths.length; i += CONCURRENCY) {
    const results = await Promise.all(
      paths.slice(i, i + CONCURRENCY).map((p) => checkPage(ctx, p))
    )
    for (const r of results) all.push(...r)
  }
  return all
}

test.describe("Console and network errors", () => {
  test("dark theme pages hydrate cleanly", async ({ dark }) => {
    expect(await checkBatch(dark, darkPaths)).toEqual([])
  })

  test("light theme pages hydrate cleanly", async ({ light }) => {
    expect(await checkBatch(light, LIGHT)).toEqual([])
  })
})

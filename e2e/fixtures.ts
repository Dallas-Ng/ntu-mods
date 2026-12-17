/**
 * Browser contexts (fixtures.ts)
 *
 * Provides: worker-scoped browser contexts for the specs that drive a browser:
 * `dark` and `light`. Why: one context per worker instead of one per test, and
 * third-party hosts are stubbed so analytics and consent calls cannot flake CI.
 * Used by: runtime.spec.ts.
 */

import { test as base, type BrowserContext } from "@playwright/test"

import { BASE_URL } from "./lib/urls"

// One context per worker instead of one per test: context setup was a visible
// slice of the run. Tests open (and close) their own pages.
interface WorkerFixtures {
  dark: BrowserContext
  light: BrowserContext
}

const themed =
  (theme: "dark" | "light") =>
  async (
    { browser }: { browser: import("@playwright/test").Browser },
    use: (c: BrowserContext) => Promise<void>
  ) => {
    const ctx = await browser.newContext()
    await ctx.addInitScript((t) => {
      try {
        localStorage.setItem("theme", t)
      } catch {}
    }, theme)
    // Analytics/consent hosts are not ours to test and make CI flaky: answer
    // every cross-origin request with an empty 200.
    const origin = new URL(BASE_URL).origin
    await ctx.route(
      (u) => u.origin !== origin,
      (route) =>
        route.fulfill({
          status: 200,
          body: "",
          contentType:
            route.request().resourceType() === "script"
              ? "application/javascript"
              : "text/plain"
        })
    )
    await use(ctx)
    await ctx.close()
  }

export const test = base.extend<object, WorkerFixtures>({
  dark: [themed("dark"), { scope: "worker" }],
  light: [themed("light"), { scope: "worker" }]
})

export { expect } from "@playwright/test"

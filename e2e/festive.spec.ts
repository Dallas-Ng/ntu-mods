/**
 * Festive side art (festive.spec.ts)
 *
 * Tests: the side art scrolls at its own rate after a page gets shorter, and
 * still works when storage is blocked. Why: both broke once without anything
 * else failing. How: opens /exams with the preview hash, so it runs on any
 * date. Needs: the preview server.
 */

import { expect, test, type Page } from "@playwright/test"

const open = async (page: Page) => {
  await page.setViewportSize({ width: 1536, height: 900 })
  await page.goto("/exams#festive-christmas")
  await expect(page.locator("main > [data-festive]")).toHaveCount(2)
}

/** Pixels the left strip moves for each pixel scrolled. */
const rate = (page: Page) =>
  page.evaluate(() => {
    const strip = document.querySelector("main > [data-festive] > * > *")
    const motion = strip
      ?.getAnimations()
      .find((animation) => !(animation.timeline instanceof DocumentTimeline))
    const { iterations = 0 } = motion?.effect?.getTiming() ?? {}
    const range = document.documentElement.scrollHeight - innerHeight
    return (iterations * (innerHeight + 160)) / range
  })

test.describe("festive side art", () => {
  test("keeps its scroll rate when the page gets shorter", async ({ page }) => {
    await open(page)
    await expect.poll(() => rate(page)).toBeCloseTo(0.88, 2)
    const height = () =>
      page.evaluate(() => document.documentElement.scrollHeight)
    const before = await height()
    await page.getByPlaceholder("Search by module code or name").fill("SC1003")
    await expect.poll(height).toBeLessThan(before / 2)
    await expect.poll(() => rate(page)).toBeCloseTo(0.88, 2)
  })

  test("still moves, without errors, when storage is blocked", async ({
    page
  }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    await page.addInitScript(() => {
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw new DOMException("Blocked", "SecurityError")
        }
      })
    })
    await open(page)
    await expect.poll(() => rate(page)).toBeCloseTo(0.88, 2)
    expect(errors).toEqual([])
  })
})

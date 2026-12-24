import { expect, test } from "@playwright/test"

test("smaller changes open smoothly every time and leave scrolling alone", async ({
  page
}) => {
  await page.goto("/changelog", { waitUntil: "networkidle" })
  const details = page.locator("main details").first()
  const summary = details.locator("summary")
  const height = () =>
    details.evaluate((el) => el.getBoundingClientRect().height)
  const closed = await height()

  // The second time used to skip the transition.
  for (let time = 0; time < 2; time++) {
    const steps = await details.evaluate(async (el) => {
      const heights = new Set<number>()
      el.querySelector("summary")?.click()
      const end = performance.now() + 700
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame)
        heights.add(el.getBoundingClientRect().height)
      }
      return heights.size
    })
    expect(steps).toBeGreaterThan(4)
    await summary.click()
    await expect(details).not.toHaveAttribute("open")
  }

  // Clicked again on the way, it goes back to closed.
  await details.evaluate(async (el) => {
    el.querySelector("summary")?.click()
    await new Promise((resolve) => setTimeout(resolve, 80))
    el.querySelector("summary")?.click()
  })
  await expect(details).not.toHaveAttribute("open")
  expect(await height()).toBe(closed)

  // Closing used to hold the page where it was from then on.
  const before = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0, 600)
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(before + 300)
})

test("loads React on a phone only once the page is scrolled", async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const scripts: string[] = []
  page.on("request", (request) => {
    if (request.resourceType() === "script") scripts.push(request.url())
  })
  const menu = () => scripts.filter((url) => url.includes("/article-toc."))

  await page.goto("/changelog", { waitUntil: "networkidle" })
  expect(menu()).toEqual([])

  await page.mouse.wheel(0, 1500)
  await expect(
    page.getByRole("button", { name: /on this page/i })
  ).toBeVisible()
  expect(menu().length).toBeGreaterThan(0)
})

// A failed history read only warns, so a deploy still goes out. CI builds from
// a shallow clone like the deploy does, so this is where it would show.
test("lists the merged pull requests and counts them on the landing page", async ({
  page
}) => {
  await page.goto("/changelog")
  expect(
    await page.locator('main details a[href*="/pull/"]').count()
  ).toBeGreaterThan(100)
  await page.goto("/")
  await expect(page.getByText(/changes in 12 months/i).first()).toBeAttached()
})

/**
 * The items a build prerenders pages for: all of them, or with
 * PRERENDER_MODULE_LIMIT=N (CI uses 60) about N, every nth of the sorted list
 * so they spread across schools and semesters. A module page left out renders
 * on demand through 404.astro.
 */
export function prerenderSample<T>(items: T[]): T[] {
  const limit = Number(process.env.PRERENDER_MODULE_LIMIT) || items.length
  const step = Math.max(1, Math.ceil(items.length / limit))
  return items.filter((_, i) => i % step === 0)
}

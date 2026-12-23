/**
 * `client:scroll` hydrates an island once the page is scrolled, or the pointer
 * or focus reaches it: for the "On this page" navs, whose links work without
 * JavaScript and which only have something to do once the reader moves.
 *
 * `client:scroll="(min-width: 1024px)"` also waits for the media query, so an
 * island hidden at this width never hydrates.
 */
import type { ClientDirective } from "astro"

const ISLAND_EVENTS = ["pointerover", "focusin"]

const scrollDirective: ClientDirective = (load, { value }, el) => {
  const media = typeof value === "string" ? window.matchMedia(value) : null

  const start = async (): Promise<void> => {
    if (media && !media.matches) return
    window.removeEventListener("scroll", start)
    for (const name of ISLAND_EVENTS) el.removeEventListener(name, start)
    const hydrate = await load()
    await hydrate()
  }

  window.addEventListener("scroll", start, { passive: true })
  for (const name of ISLAND_EVENTS) el.addEventListener(name, start)
  // Opened at a # link, or restored part way down.
  if (window.scrollY > 0) void start()
}

export default scrollDirective

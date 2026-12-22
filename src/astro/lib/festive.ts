// Festive art around the edges of the page. It only fills empty space (side
// gutters at least 64px wide, and over the navbar logo) and never takes a click,
// moves the layout or reaches screen readers; reduced motion turns movement off.
// A full-width page marks the parent of its text column with `data-content-edge`.
// Pages are prerendered and cached, so the date is checked in the browser. The
// art is a separate chunk that only downloads while a festival is on.
import { festivalOn, isFestival } from "@/lib/festive"

const load = () => {
  // `#festive-christmas` or `#festive-new-year` previews a festival on any date.
  // A hash, not a query: /timetable reads unknown query keys as shared modules.
  const preview = window.location.hash.replace("#festive-", "")
  const festival = isFestival(preview) ? preview : festivalOn()
  if (!festival) return
  void import("@/astro/lib/festive-scene")
    .then(({ decorate }) => decorate(festival))
    // Decoration only: a failed download must not surface as an error.
    .catch(() => {})
}

// Last in line: after the page has loaded and once the browser is idle, so it
// never competes with the first paint or with islands hydrating.
const loadWhenIdle = () => {
  // Safari below 18.4 has no requestIdleCallback.
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(load, { timeout: 3000 })
  } else {
    window.setTimeout(load, 500)
  }
}

if (document.readyState === "complete") {
  loadWhenIdle()
} else {
  window.addEventListener("load", loadWhenIdle, { once: true })
}

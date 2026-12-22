// Festive art around the edges of the page (docs/design.md, Festive art).
// Pages are prerendered and cached, so the date is checked in the browser. The
// art is a separate chunk that only downloads while a festival is on.
const load = () => {
  void import("@/lib/festive")
    .then(({ festivalOn, isFestival }) => {
      // `#festive-christmas` or `#festive-new-year` previews a festival on any
      // date. A hash, not a query: /timetable reads unknown query keys as
      // shared modules.
      const preview = window.location.hash.replace("#festive-", "")
      const festival = isFestival(preview) ? preview : festivalOn()
      if (!festival) return
      return import("@/astro/lib/festive-scene").then(({ decorate }) =>
        decorate(festival)
      )
    })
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

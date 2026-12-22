// Festive ASCII art around the edges of the page (docs/design.md, Festive art).
// Pages are prerendered and cached, so the date is checked in the browser. The
// art is a separate chunk that only downloads while a festival is on.
import { festivalOn, isFestival } from "@/lib/festive"

// `#festive-christmas` or `#festive-new-year` previews a festival on any date.
// A hash, not a query: /timetable reads unknown query keys as shared modules.
const preview = window.location.hash.replace("#festive-", "")
const festival = isFestival(preview) ? preview : festivalOn()

if (festival) {
  void import("@/astro/lib/festive-scene")
    .then(({ decorate }) => decorate(festival))
    // Decoration only: a failed download must not surface as an error.
    .catch(() => {})
}

/** Below the navbar, where `scroll-mt-24` lands a section too. */
const TOP_EDGE = 96
const BOTTOM_GAP = 24

const MIN_MS = 260
const MAX_MS = 500
const MS_PER_PX = 0.4

/**
 * Opens and closes a `<details>` through the `.details-panel` transition in
 * globals.css. The browser hides the content the moment `open` goes, so closing
 * marks the panel collapsed first and removes `open` once it has shrunk.
 * Without this script, or when a link or find in page opens it, it just opens.
 */
export const animateDetails = (details: HTMLDetailsElement) => {
  const summary = details.querySelector("summary")
  const panel = details.querySelector<HTMLElement>(".details-panel")
  if (!summary || !panel) return

  let run = 0
  /** Scrolls the page by `offset` on every frame of the transition. */
  const scrollAlong = (offset: () => number) => {
    const current = ++run
    const root = document.documentElement
    // The browser's own scroll anchoring would move the page a second time.
    root.style.overflowAnchor = "none"
    const step = () => {
      if (current !== run) return
      window.scrollBy({ top: offset(), behavior: "instant" })
      if (details.open && panel.getAnimations().length > 0)
        requestAnimationFrame(step)
      else root.style.overflowAnchor = ""
    }
    step()
  }

  /** Longer lists take longer, so they do not rush past. */
  const setPace = () => {
    const height = panel.firstElementChild?.scrollHeight ?? 0
    const duration = Math.min(MAX_MS, MIN_MS + height * MS_PER_PX)
    panel.style.setProperty("--details-duration", `${Math.round(duration)}ms`)
  }

  const hiddenBelow = () =>
    details.getBoundingClientRect().bottom + BOTTOM_GAP - window.innerHeight

  /**
   * Brings the end of the list into view, but never its start out of it. What
   * was already past the edge is made up over the transition, not at once.
   */
  const keepInView = (hiddenBefore: number) => () => {
    const left = 1 - Number(getComputedStyle(panel).opacity)
    const { top } = details.getBoundingClientRect()
    const hidden = hiddenBelow() - Math.max(0, hiddenBefore) * left
    return Math.max(0, Math.min(hidden, top - TOP_EDGE))
  }

  const close = async () => {
    const { top } = summary.getBoundingClientRect()
    panel.dataset.collapsed = ""
    // A button below its list would run from the pointer as the list closes.
    scrollAlong(() => summary.getBoundingClientRect().top - top)
    await Promise.allSettled(panel.getAnimations().map((a) => a.finished))
    // Clicked again on the way: the later click decides.
    if (!("collapsed" in panel.dataset) || panel.getAnimations().length > 0)
      return
    details.open = false
    delete panel.dataset.collapsed
  }

  summary.addEventListener("click", (event) => {
    event.preventDefault()
    if (details.open && !("collapsed" in panel.dataset)) {
      void close()
      return
    }
    if (!details.open) {
      // Collapsed while still closed, where nothing transitions: collapsing an
      // open panel would animate from its full height, and so not at all.
      panel.dataset.collapsed = ""
      panel.getBoundingClientRect()
      details.open = true
      panel.getBoundingClientRect()
      setPace()
    }
    const hiddenBefore = hiddenBelow()
    delete panel.dataset.collapsed
    scrollAlong(keepInView(hiddenBefore))
  })
}

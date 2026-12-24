/** Opens every collapsed section around (and including) an element. */
const openDetailsAround = (element: Element | null) => {
  for (let node = element; node; node = node.parentElement) {
    if (node instanceof HTMLDetailsElement) node.open = true
  }
}

/**
 * Makes `#id` links land on their target when it is a closed `<details>` or
 * sits inside one: browsers only open the ancestors, and not all of them do.
 */
export const openDetailsFromHash = () => {
  const open = () => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    const target = id ? document.getElementById(id) : null
    if (!target?.closest("details")) return
    openDetailsAround(target)
    target.scrollIntoView()
  }
  open()
  window.addEventListener("hashchange", open)
}

export const select = (root, selector) =>
  Array.from(root.querySelectorAll(selector))

export function remove(root, selector) {
  for (const node of select(root, selector)) node.remove()
}

export function island(root, name) {
  return root.querySelector(`astro-island[component-url*="/${name}."]`)
}

const BLOCK_TAGS = new Set([
  "ARTICLE",
  "BLOCKQUOTE",
  "DIV",
  "FIGCAPTION",
  "FIGURE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "LI",
  "OL",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "UL"
])

const classHas = (node, name) =>
  (node.getAttribute("class") ?? "").split(/\s+/).includes(name)

function isCardAnchor(anchor) {
  if (classHas(anchor, "bg-muted")) return true
  const parent = anchor.parentElement
  if (!parent) return false
  if (classHas(parent, "grid")) return true
  return (
    Array.from(parent.children).filter(
      (child) => child.tagName === "A" && child.hasAttribute("href")
    ).length > 1
  )
}

function blockify(document, root) {
  for (const node of Array.from(
    root.querySelectorAll("span.block, div.block")
  )) {
    const paragraph = document.createElement("p")
    if (node.hasAttribute("data-card-title"))
      paragraph.setAttribute("data-card-title", "")
    while (node.firstChild) paragraph.appendChild(node.firstChild)
    node.parentNode.replaceChild(paragraph, node)
  }
}

// Card anchors wrap whole headings and paragraphs in HTML. In Markdown the
// link belongs on the title, with the metadata and description below it. Each
// card becomes its own block so Turndown never glues neighbours together.
export function splitCardLinks({ document, content }) {
  const anchors = select(content, "a[href]")
  const cards = new Set(anchors.filter((anchor) => isCardAnchor(anchor)))
  for (const anchor of anchors) {
    if (anchor.closest("pre, code") || !anchor.parentNode) continue
    const card = cards.has(anchor)
    const title =
      anchor.querySelector("h2, h3, h4") ??
      anchor.querySelector("p, strong, span.block.font-semibold") ??
      (card
        ? anchor.querySelector("span.font-semibold, [class~='font-semibold']")
        : null)
    if (!title) {
      if (!card) continue
      const paragraph = document.createElement("p")
      anchor.parentNode.replaceChild(paragraph, anchor)
      paragraph.appendChild(anchor)
      continue
    }
    title.setAttribute("data-card-title", "")
    const link = document.createElement("a")
    link.setAttribute("href", anchor.getAttribute("href"))
    link.innerHTML = title.innerHTML
    title.textContent = ""
    title.appendChild(link)
    const block = document.createElement("div")
    block.innerHTML = anchor.innerHTML
    blockify(document, block)
    const blockTitle = block.querySelector("[data-card-title]")
    if (blockTitle && !BLOCK_TAGS.has(blockTitle.tagName)) {
      const paragraph = document.createElement("p")
      blockTitle.parentNode.replaceChild(paragraph, blockTitle)
      paragraph.appendChild(blockTitle)
    }
    blockTitle?.removeAttribute("data-card-title")
    anchor.parentNode.replaceChild(block, anchor)
  }
}

export function discardIslands(context, names) {
  for (const name of names)
    remove(context.content, `astro-island[component-url*="/${name}."]`)
}

export function listLinks(document, links) {
  if (!links.length) return
  const list = document.createElement("ul")
  links[0].parentNode.insertBefore(list, links[0])
  for (const link of links) {
    list.appendChild(document.createElement("li")).appendChild(link)
  }
}

export function stripHeadingPermalinks(content) {
  for (const link of select(
    content,
    'h2 a[href^="#"], h3 a[href^="#"], h4 a[href^="#"]'
  )) {
    if (link.textContent.trim() === "#") link.remove()
  }
}

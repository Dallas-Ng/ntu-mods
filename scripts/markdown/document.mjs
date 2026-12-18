import TurndownService from "turndown"
import { gfm } from "turndown-plugin-gfm"

const converter = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced"
})
converter.use(gfm)
converter.addRule("detailsHeading", {
  filter: "summary",
  replacement(content, node) {
    const depth = node.parentElement?.parentElement?.closest("details") ? 3 : 2
    return `\n\n${"#".repeat(depth)} ${content.trim()}\n\n`
  }
})
converter.addRule("singleLineTableCell", {
  filter: ["th", "td"],
  replacement(content, cell) {
    const text = content
      .trim()
      .replace(/\s*\n\s*/g, " ")
      .replaceAll("|", "\\|")
    return `${cell.previousElementSibling ? " " : "| "}${text} |`
  }
})

function islandLang(block) {
  const island = block.closest?.("astro-island")
  const raw = island?.getAttribute("props")
  if (!raw) return ""
  try {
    const props = JSON.parse(raw)
    const lang = props?.lang
    if (Array.isArray(lang)) return typeof lang[1] === "string" ? lang[1] : ""
    return typeof lang === "string" ? lang : ""
  } catch {
    return ""
  }
}

// Rebuild CodeBlock wrappers before Turndown sees them. StaticCode carries the
// exact source and language in data attributes. React CodeBlocks render one
// line per span, with no newlines between them, so join the line contents and
// keep their title as a heading paragraph.
export function convertCodeBlocks({ document, content }) {
  for (const block of Array.from(
    content.querySelectorAll('[data-slot="code-block"]')
  )) {
    let code
    if (block.hasAttribute("data-code")) {
      code = block.getAttribute("data-code") ?? ""
    } else {
      const lines = Array.from(
        block.querySelectorAll('[data-slot="code-block-line"]')
      ).map((line) => {
        const lineContent =
          line.querySelector('[data-slot="code-block-line-content"]') ?? line
        return (lineContent.textContent ?? "").replace(/\n$/, "")
      })
      code = lines.length
        ? lines.join("\n")
        : (block.querySelector("pre")?.textContent ?? "").replace(/\n$/, "")
    }
    const codeElement = block.querySelector("pre code")
    const classLang =
      /(?:^|\s)language-([^\s]+)/.exec(
        codeElement?.getAttribute("class") ?? ""
      )?.[1] ?? ""
    const lang = (
      block.getAttribute("data-code-lang") ||
      classLang ||
      islandLang(block) ||
      "text"
    ).trim()
    const title = (
      block.getAttribute("data-code-title") ||
      block.querySelector('[data-slot="code-block-title"]')?.textContent ||
      ""
    ).trim()

    const pre = document.createElement("pre")
    const element = document.createElement("code")
    element.setAttribute("class", `language-${lang}`)
    element.textContent = code
    pre.appendChild(element)

    const parent = block.parentNode
    if (!parent) continue
    if (title) {
      const heading = document.createElement("p")
      const strong = document.createElement("strong")
      strong.textContent = title
      heading.appendChild(strong)
      parent.insertBefore(heading, block)
    }
    parent.replaceChild(pre, block)
  }
}

export function prepareDocument(content) {
  for (const node of Array.from(
    content.querySelectorAll(
      "script, style, template, noscript, svg, nav, [hidden], [aria-hidden=true]:not([role=gridcell]), [role=status], .sr-only"
    )
  )) {
    node.remove()
  }
}

export function renderDocument({
  document,
  content,
  url,
  navigation,
  pageSources
}) {
  convertCodeBlocks({ document, content })
  for (const node of Array.from(
    content.querySelectorAll(
      "button, input, select, textarea, [role=tablist], h3:empty"
    )
  )) {
    const heading = node.parentElement
    node.remove()
    if (heading?.matches("h3") && !heading.textContent.trim()) heading.remove()
  }
  // The GFM plugin needs a header row. Keep headerless key/value tables as
  // tables by adding generic headers without promoting a data row.
  for (const table of Array.from(content.querySelectorAll("table"))) {
    const first = table.querySelector("tr")
    if (first && !first.querySelector("th")) {
      const head = document.createElement("thead")
      const row = document.createElement("tr")
      Array.from(first.cells).forEach((_, index) => {
        const cell = document.createElement("th")
        cell.textContent =
          first.cells.length === 2
            ? ["Field", "Value"][index]
            : `Column ${index + 1}`
        row.appendChild(cell)
      })
      head.appendChild(row)
      table.insertBefore(head, table.firstChild)
    }
  }
  for (const node of Array.from(
    content.querySelectorAll("a[href], img[src]")
  )) {
    const attribute = node.tagName === "A" ? "href" : "src"
    const value = node.getAttribute(attribute)
    if (!value || value.startsWith("#") || node.closest("pre, code")) continue
    const target = URL.parse(value, url)
    if (!target || target.origin !== url.origin) continue
    const path = target.pathname.replace(/\/$/, "") || "/"
    if (attribute === "href" && navigation.has(path) && pageSources.has(path)) {
      target.pathname = path === "/" ? "/index.md" : `${path}.md`
    }
    node.setAttribute(attribute, target.href)
  }

  const title = document.title.trim()
  const description = document
    .querySelector('meta[name="description"]')
    ?.getAttribute("content")
    ?.trim()
  const heading = content.querySelector("h1")
  const headingMarkdown = heading
    ? converter.turndown(heading.outerHTML)
    : `# ${title || "NTUMods"}`
  heading?.remove()
  const body = converter.turndown(content)
  return [
    headingMarkdown,
    !content.querySelector("p") && description && !body.includes(description)
      ? description
      : "",
    body
  ]
}

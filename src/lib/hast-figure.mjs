/**
 * Sätteri hast plugin: wraps a lone markdown image in <figure>, with a
 * <figcaption> that is always present: the image's title
 * (`![alt](src "caption")`), else its alt text. A visible caption next to the
 * image is an image-search signal and keeps screenshots readable without
 * zooming. Also lazy-loads and async-decodes the image; the title is dropped so
 * it does not double as a hover tooltip.
 *
 * Theme support: if `public/<name>-dark.<ext>` exists beside a `/articles/`
 * image, both are emitted and globals.css shows the one matching the active
 * theme (`.img-light` / `.img-dark`).
 *
 * Smaller copies: `public/<name>-800.webp` and `-1200.webp`, if they exist, are
 * offered to the browser through `srcset`. Without them the original is used.
 */
import fs from "node:fs"
import path from "node:path"

const isBlank = (node) => node.type === "text" && !node.value.trim()

/** Pixel size of a /articles/*.webp, read from its header (no image dependency).
 *  Written as width/height so the browser reserves the space before the image
 *  loads, and a theme swap between same-sized light/dark twins never reflows. */
const webpSize = (src) => {
  try {
    const fd = fs.openSync(path.join(process.cwd(), "public", src), "r")
    const b = Buffer.alloc(32)
    fs.readSync(fd, b, 0, 32, 0)
    fs.closeSync(fd)
    if (b.toString("ascii", 8, 12) !== "WEBP") return null
    const kind = b.toString("ascii", 12, 16)
    if (kind === "VP8 ")
      return {
        width: b.readUInt16LE(26) & 0x3fff,
        height: b.readUInt16LE(28) & 0x3fff
      }
    if (kind === "VP8L") {
      const v = b.readUInt32LE(21)
      return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }
    }
    if (kind === "VP8X")
      return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  } catch {}
  return null
}

// In px: the article column beside the contents list, the screen width where
// that list appears (articles/[slug].astro), and the height cap (prose.css).
const COLUMN = 768
const TWO_COLUMNS = 1024
const MAX_HEIGHT = 512

/**
 * `srcset` and `sizes` for an image with smaller copies. The image is laid out
 * from `sizes`, so it must never be less than the width it is shown at.
 */
const responsive = (src, { width, height }) => {
  // The number in the name is the target; the file may be slightly wider.
  const copies = [800, 1200].flatMap((target) => {
    const copy = src.replace(/\.webp$/, `-${target}.webp`)
    const size = webpSize(copy)
    return size ? [[copy, size.width]] : []
  })
  if (copies.length === 0) return null
  // As wide as the height cap allows. Below TWO_COLUMNS the column is the screen.
  const widest = Math.ceil((MAX_HEIGHT * width) / height)
  return {
    srcSet: [...copies, [src, width]].map(([s, w]) => `${s} ${w}w`).join(", "),
    sizes: [
      ...(widest > COLUMN ? [`(min-width: ${TWO_COLUMNS}px) ${COLUMN}px`] : []),
      ...(widest < TWO_COLUMNS ? [`(min-width: ${widest}px) ${widest}px`] : []),
      "100vw"
    ].join(", ")
  }
}

const darkVariant = (src) => {
  if (typeof src !== "string" || !src.startsWith("/articles/")) return null
  const dark = src.replace(/(\.\w+)$/, "-dark$1")
  return dark !== src && fs.existsSync(path.join(process.cwd(), "public", dark))
    ? dark
    : null
}

const isEl = (n, tag) => n.type === "element" && n.tagName === tag

/** Plain text of a node, for the card title. */
const textOf = (n) =>
  n.type === "text" ? n.value : (n.children ?? []).map(textOf).join("")

/**
 * CTA card: a blockquote whose last paragraph is a link titled "cta" becomes a
 * card with a button.
 *
 *   > **Start planning**
 *   >
 *   > One sentence of context.
 *   >
 *   > [Browse modules](/mods "cta")
 */
const ctaCard = {
  filter: ["blockquote"],
  visit(node, ctx) {
    const paras = node.children.filter((c) => isEl(c, "p"))
    const last = paras[paras.length - 1]
    const link = last?.children.find(
      (c) => isEl(c, "a") && c.properties.title === "cta"
    )
    if (!link) return
    const { title: _title, ...props } = link.properties
    const [head, ...body] = paras.slice(0, -1)
    ctx.replaceNode(node, {
      type: "element",
      tagName: "div",
      properties: { className: ["article-cta", "not-prose"] },
      children: [
        ...(head
          ? [
              {
                type: "element",
                tagName: "p",
                properties: { className: ["article-cta-title"] },
                children: [{ type: "text", value: textOf(head) }]
              }
            ]
          : []),
        ...body,
        {
          ...link,
          properties: { ...props, className: ["article-cta-button"] }
        }
      ]
    })
  }
}

/**
 * Wraps each table in a rounded frame (`.table-wrap`) around a scroll box
 * (`.table-scroll`), so a table wider than the screen scrolls inside its own
 * box instead of stretching the page. The frame stays put and shows an edge
 * fade while there is more to scroll to (see globals.css and the script in
 * articles/[slug].astro).
 */
const wrappedTables = new WeakSet()

const wrapTable = (node, ctx) => {
  if (wrappedTables.has(node)) return
  const table = { ...node }
  wrappedTables.add(table)
  ctx.replaceNode(node, {
    type: "element",
    tagName: "div",
    properties: { className: ["table-wrap", "not-prose"] },
    children: [
      {
        type: "element",
        tagName: "div",
        properties: { className: ["table-scroll"] },
        children: [table]
      }
    ]
  })
}

export default {
  name: "figure-captions",
  element: {
    filter: ["p", "blockquote", "table"],
    visit(node, ctx) {
      if (node.tagName === "table") return wrapTable(node, ctx)
      if (node.tagName === "blockquote") return ctaCard.visit(node, ctx)
      const kids = node.children.filter((c) => !isBlank(c))
      const img = kids[0]
      if (kids.length !== 1 || img.type !== "element" || img.tagName !== "img")
        return
      const { alt = "", title, ...rest } = img.properties
      const caption = String(title || alt).trim()
      const dark = darkVariant(rest.src)
      const image = (props) => {
        const src = props.src ?? rest.src
        const size = typeof src === "string" ? webpSize(src) : null
        return {
          ...img,
          properties: {
            ...rest,
            alt,
            loading: "lazy",
            decoding: "async",
            ...size,
            ...(size && responsive(src, size)),
            ...props
          }
        }
      }
      ctx.replaceNode(node, {
        type: "element",
        tagName: "figure",
        properties: {},
        children: [
          ...(dark
            ? [
                image({ className: ["img-light"] }),
                image({ src: dark, className: ["img-dark"] })
              ]
            : [image({})]),
          ...(caption
            ? [
                {
                  type: "element",
                  tagName: "figcaption",
                  properties: {},
                  children: [{ type: "text", value: caption }]
                }
              ]
            : [])
        ]
      })
    }
  }
}

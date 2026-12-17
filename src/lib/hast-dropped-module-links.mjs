/**
 * Sätteri hast plugin: unwraps Markdown links whose target is a module path
 * missing from the course data, keeping the link text and dropping the <a>.
 * Article sources are never edited, and links to dropped courses stop breaking
 * the site (and the strict e2e module-link check) after a data refresh.
 */
import { isKnownModulePath } from "./known-module-paths.ts"

export default {
  name: "strip-unknown-module-links",
  element: {
    filter: ["a"],
    visit(node, ctx) {
      const href = node.properties?.href
      if (typeof href !== "string" || isKnownModulePath(href)) return
      ctx.replaceNode(node, node.children)
    }
  }
}

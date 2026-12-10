import { describe, expect, it } from "vitest"

import {
  createPageSplitter,
  extractHtmlClasses,
  filterCssForClasses,
  parseCssNodes
} from "../../scripts/split-critical-css.mjs"

const filter = (css: string, classes: string[] = []) =>
  filterCssForClasses(css, new Set(classes))

describe("extractHtmlClasses", () => {
  it("collects tokens from double and single quoted class attributes", () => {
    const html =
      "<div class=\"flex items-center\"><span class='text-sm  font-bold'>hi</span></div>"
    expect([...extractHtmlClasses(html)].sort()).toEqual([
      "flex",
      "font-bold",
      "items-center",
      "text-sm"
    ])
  })

  it("ignores class-like text inside style and script blocks", () => {
    const html = [
      "<style>.from-style{color:red}</style>",
      "<script>const fromScript = 'from-script'</script>",
      '<div class="real">x</div>'
    ].join("")
    const classes = extractHtmlClasses(html)
    expect(classes.has("real")).toBe(true)
    expect(classes.has("from-style")).toBe(false)
    expect(classes.has("from-script")).toBe(false)
  })

  it("decodes HTML entities so arbitrary-value classes match CSS", () => {
    const html = '<p class="[&amp;>a:hover]:text-foreground"></p>'
    expect(extractHtmlClasses(html).has("[&>a:hover]:text-foreground")).toBe(
      true
    )
  })
})

describe("filterCssForClasses: escaped Tailwind selectors", () => {
  it("matches variant, opacity-slash and arbitrary-value classes", () => {
    const css = [
      ".sm\\:grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}",
      ".bg-foreground\\/10{background-color:color-mix(in oklab,black 10%,transparent)}",
      ".\\[\\&\\>a\\:hover\\]\\:text-foreground a:hover{color:red}",
      ".not-used{color:blue}"
    ].join("")

    const result = filter(css, [
      "sm:grid-cols-2",
      "bg-foreground/10",
      "[&>a:hover]:text-foreground"
    ])

    expect(result).toContain(".sm\\:grid-cols-2{")
    expect(result).toContain(".bg-foreground\\/10{")
    expect(result).toContain(
      ".\\[\\&\\>a\\:hover\\]\\:text-foreground a:hover{"
    )
    expect(result).not.toContain("not-used")
  })

  it("unescapes hex escapes such as \\32 xl for 2xl classes", () => {
    const css = ".\\32 xl\\:block{display:block}"
    expect(filter(css, ["2xl:block"])).toBe(css)
    expect(filter(css, [])).toBe("")
  })
})

describe("filterCssForClasses: runtime-toggled classes", () => {
  it("keeps the navbar's scroll shadow on pages that never render it", () => {
    const css = ".shadow{box-shadow:0 1px 3px #0000001a}.unused{color:red}"
    expect(filter(css, [])).toBe(".shadow{box-shadow:0 1px 3px #0000001a}")
  })
})

describe("filterCssForClasses: dark mode", () => {
  it("always keeps a bare .dark rule", () => {
    const css = ".dark{--background:0 0% 0%}"
    expect(filter(css)).toBe(css)
  })

  it("treats .dark as always allowed inside dark variant selectors", () => {
    const css = ".dark\\:bg-black:where(.dark,.dark *){background:#000}"
    expect(filter(css, ["dark:bg-black"])).toBe(css)
    // The utility class itself must still be present in the page.
    expect(filter(css, [])).toBe("")
  })

  it("keeps descendant rules that hang off .dark", () => {
    const css = ".dark .card{background:#000}"
    expect(filter(css, ["card"])).toBe(css)
  })
})

describe("filterCssForClasses: preserved at-rules", () => {
  it("keeps @layer properties, @layer theme and @layer base in full", () => {
    const css = [
      "@layer properties{@supports (x:y){*,:before{--tw-x:0}}}",
      "@layer theme{:root,:host{--color-black:#000}}",
      "@layer base{*,:after{box-sizing:border-box}:root{color-scheme:light}.dark{--background:0 0% 0%}}"
    ].join("")
    expect(filter(css)).toBe(css)
  })

  it("keeps @keyframes and @property regardless of class usage", () => {
    const css = [
      "@keyframes spin{to{transform:rotate(1turn)}}",
      "@-webkit-keyframes fade{from{opacity:0}}",
      "@property --tw-shadow{syntax:'*';inherits:false;initial-value:0 0 #0000}",
      '@charset "utf-8";',
      '@import "tailwindcss";'
    ].join("")
    expect(filter(css)).toBe(css)
  })
})

describe("filterCssForClasses: nested wrappers", () => {
  const css = [
    "@media (min-width:640px){.used{display:block}.unused{display:none}}",
    "@media (min-width:640px){.unused{display:none}}",
    "@supports (display:grid){.used{display:grid}}",
    "@supports (display:grid){.unused{display:grid}}",
    "@layer utilities{.used{color:red}.unused{color:blue}}"
  ].join("")

  it("filters inside @media/@supports/@layer and keeps used rules", () => {
    const result = filter(css, ["used"])
    expect(result).toContain("@media (min-width:640px){.used{display:block}}")
    expect(result).toContain("@supports (display:grid){.used{display:grid}}")
    expect(result).toContain("@layer utilities{.used{color:red}}")
  })

  it("drops wrappers that end up empty after filtering", () => {
    const result = filter(css, ["used"])
    expect(result.match(/@media \(min-width:640px\)/g)).toHaveLength(1)
    expect(result.match(/@supports \(display:grid\)/g)).toHaveLength(1)
    expect(result).not.toContain("unused")
  })

  it("drops every wrapper when nothing is used", () => {
    expect(filter(css)).toBe("")
  })

  it("keeps nested @layer wrappers that still contain rules", () => {
    const nested =
      "@layer utilities{@media (min-width:640px){.used{color:red}}}"
    expect(filter(nested, ["used"])).toBe(nested)
  })
})

describe("filterCssForClasses: selector-level rules", () => {
  it("keeps rules without class selectors", () => {
    const css =
      ":root{--x:1}body{margin:0}[data-slot=x]{display:block}*{padding:0}"
    expect(filter(css)).toBe(css)
  })

  it("keeps only the used selectors of a comma-separated list", () => {
    expect(filter(".used,.unused{color:red}", ["used"])).toBe(
      ".used{color:red}"
    )
    expect(filter(":root,.unused{color:red}", [])).toBe(":root{color:red}")
    expect(filter(".unused,.also-unused,.used{color:red}", ["used"])).toBe(
      ".used{color:red}"
    )
  })

  it("does not drop a rule because a :not() class is absent", () => {
    const css = ".a:not(.absent){color:red}"
    expect(filter(css, ["a"])).toBe(css)
  })

  it("ignores class-like text inside attribute selectors and strings", () => {
    const css = '[data-x=".not-a-class"]{color:red}'
    expect(filter(css)).toBe(css)
  })
})

describe("parseCssNodes", () => {
  it("handles braces and commas inside strings and comments", () => {
    const css =
      '.a{content:"},;"}/* } */@media (min-width:640px){.b{color:red}}'
    const nodes = parseCssNodes(css)

    expect(nodes.map((node) => (node as { type: string }).type)).toEqual([
      "rule",
      "comment",
      "atrule"
    ])
    const atRule = nodes[2] as {
      name: string
      prelude: string
      children: unknown[]
    }
    expect(atRule.name).toBe("media")
    expect(atRule.prelude).toBe("(min-width:640px)")
    expect(atRule.children).toHaveLength(1)
  })

  it("parses a rule body with nested braces via comments and strings", () => {
    const css = '.a{background:url("data:image/svg+xml;utf8,<svg></svg>")}'
    const nodes = parseCssNodes(css)
    expect(nodes).toHaveLength(1)
    expect((nodes[0] as { type: string }).type).toBe("rule")
  })
})

describe("createPageSplitter", () => {
  const css = "/*! tailwindcss */ .used{color:red} .unused{color:blue}"
  const page = (body: string) =>
    `<html><head><style>${css}</style></head><body>${body}</body></html>`

  it("inlines the rules the page uses and defers the whole sheet", () => {
    const result = createPageSplitter({ minSharedBytes: 10 })(
      page('<p class="used">x</p>')
    )
    expect(result?.sheets).toEqual([{ hash: expect.any(String), css }])
    const href = `/_astro/app.${result?.sheets[0].hash}.css`
    expect(result?.html).toContain(".used{color:red}")
    expect(result?.html).not.toContain(".unused")
    expect(result?.html).toContain(
      `<link rel="stylesheet" href="${href}" media="print" onload="this.media='all'">`
    )
    expect(result?.html).toContain(
      `<noscript><link rel="stylesheet" href="${href}"></noscript>`
    )
  })

  it("leaves a page it already split alone", () => {
    const splitPage = createPageSplitter({ minSharedBytes: 10 })
    const once = splitPage(page('<p class="used">x</p>'))
    expect(splitPage(once!.html)).toBeNull()
  })

  it("gives the same answer from its caches as on a first split", () => {
    const html = page('<p class="used">x</p>')
    const cold = createPageSplitter({ minSharedBytes: 10 })(html)
    const warm = createPageSplitter({ minSharedBytes: 10 })
    warm(page('<p class="unused">y</p>'))
    warm(html)
    expect(warm(html)).toEqual(cold)
  })

  it("ignores class names inside scripts, whatever the tag's case", () => {
    const result = createPageSplitter({ minSharedBytes: 10 })(
      page("<SCRIPT>const c = 'class=\"unused\"'</SCRIPT><p>x</p>")
    )
    expect(result?.criticalCss.join("")).not.toContain(".unused")
  })

  it("returns null when no stylesheet is large enough to split", () => {
    expect(
      createPageSplitter({ minSharedBytes: 1_000 })(page("<p>x</p>"))
    ).toBeNull()
  })
})

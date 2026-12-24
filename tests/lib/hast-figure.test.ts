import { describe, expect, it, vi } from "vitest"

import figures from "@/lib/hast-figure.mjs"

const draw = (src: string) => {
  const replaceNode = vi.fn()
  const img = {
    type: "element",
    tagName: "img",
    properties: { src, alt: "Alt" },
    children: []
  }
  const p = { type: "element", tagName: "p", properties: {}, children: [img] }
  figures.element.visit(p as any, { replaceNode } as any)
  return replaceNode.mock.calls[0][1].children[0].properties
}

describe("article screenshots", () => {
  it("offers the smaller copies at their real widths", () => {
    const { srcSet } = draw("/articles/ntu-campus-map-guide/overview.webp")
    expect(srcSet).toMatch(/-800\.webp 847w, .*-1200\.webp 1246w, .* 2040w$/)
  })

  // The browser lays the image out from `sizes`: too small a value shrinks it.
  it("fills the full-width column on tablets", () => {
    const { sizes } = draw("/articles/ntu-campus-map-guide/overview.webp")
    expect(sizes).toBe(
      "(min-width: 1024px) 768px, (min-width: 1007px) 1007px, 100vw"
    )
  })
})

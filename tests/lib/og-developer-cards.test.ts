import { describe, expect, it } from "vitest"

import { faqItem } from "@/components/faq/faq-content"
import { MCP_CLIENTS } from "@/lib/developers/mcp-clients"
import { DEV_LINKS } from "@/lib/developers/pages"
import { DEVELOPER_CARDS } from "../../scripts/og/developer-cards"
import { FAQ_CARD_IDS } from "../../scripts/og/page-designs"

describe("developer social cards", () => {
  it("has one card for every developer page", () => {
    const pages = [
      ...DEV_LINKS.map(({ href }) => href),
      ...MCP_CLIENTS.map(({ id }) => `/developers/mcp/${id}`)
    ]
    expect(Object.keys(DEVELOPER_CARDS).sort()).toEqual(pages.sort())
  })
})

describe("the FAQ card", () => {
  it("shows questions the page still has", () => {
    expect(FAQ_CARD_IDS.map(faqItem).every((item) => item.answer)).toBe(true)
  })
})

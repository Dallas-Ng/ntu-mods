import { renderToString } from "react-dom/server"
import { describe, expect, it } from "vitest"

import {
  ChangelogLink,
  ChangelogLinkCheckProvider
} from "@/config/changelog-data"
import { isKnownModulePath } from "@/lib/known-module-paths"
import {
  latestOfferings,
  versionedOfferings
} from "@/lib/server/db/json-source"

const html = (href: string, text: string) =>
  renderToString(
    <ChangelogLinkCheckProvider value={isKnownModulePath}>
      <ChangelogLink href={href}>{text}</ChangelogLink>
    </ChangelogLinkCheckProvider>
  )

describe("ChangelogLink", () => {
  it("renders a link to a module in the current data", () => {
    const code = latestOfferings()[0].code
    const out = html(`/mods/${code}`, code)
    expect(out).toContain(`href="/mods/${code}"`)
    expect(out).toContain(`>${code}</a>`)
  })

  it("renders a link to a versioned offering module", () => {
    const offering = versionedOfferings(0)[0]
    const href = `/mods/${offering.code}/${offering.year}/${offering.semester}`
    const out = html(href, offering.code)
    expect(out).toContain(`href="${href}"`)
  })

  it("renders a module missing from the data as plain text", () => {
    const out = html("/mods/ZZ9999", "ZZ9999")
    expect(out).toBe("ZZ9999")
    expect(out).not.toContain("<a")
  })

  it("keeps links to non-module paths", () => {
    const out = html("/developers/mcp", "MCP server")
    expect(out).toContain('href="/developers/mcp"')
    expect(out).toContain(">MCP server</a>")
  })
})

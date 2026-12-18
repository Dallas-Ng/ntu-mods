// @vitest-environment jsdom
import { describe, expect, it } from "vitest"

import { markdownTable } from "@/lib/markdown/format"
import { renderDocument } from "../../scripts/markdown/document.mjs"
import { splitCardLinks } from "../../scripts/markdown/html.mjs"
import { normaliseMarkdown } from "../../scripts/markdown/normalise.mjs"

const render = (content: HTMLElement) =>
  normaliseMarkdown(
    renderDocument({
      document,
      content,
      url: new URL("https://ntumods.com/developers"),
      navigation: new Set(),
      pageSources: new Map()
    })
      .filter(Boolean)
      .join("\n\n")
  )

describe("Markdown code blocks", () => {
  it("keeps StaticCode newlines, language and title", () => {
    const content = document.createElement("main")
    content.innerHTML = `<div data-slot="code-block" data-code="{&#10;  &quot;ok&quot;: true&#10;}" data-code-lang="json" data-code-title="Example response">
      <pre><code><span data-slot="code-block-line"><span data-slot="code-block-line-content">{</span></span></code></pre>
    </div>`

    const markdown = render(content)

    expect(markdown).toContain("**Example response**")
    expect(markdown).toContain('```json\n{\n  "ok": true\n}\n```')
  })

  it("joins React CodeBlock line spans and keeps blank lines", () => {
    const content = document.createElement("main")
    content.innerHTML = `<astro-island props='{"lang":[0,"bash"]}'>
      <div data-slot="code-block">
        <div data-slot="code-block-title">Request</div>
        <pre data-slot="code-block-content"><code data-slot="code-block-code">
          <span data-slot="code-block-line"><span data-slot="code-block-line-content">curl https://ntumods.com</span></span>
          <span data-slot="code-block-line"><span data-slot="code-block-line-content">\n</span></span>
          <span data-slot="code-block-line"><span data-slot="code-block-line-content">  -H 'Accept: application/json'</span></span>
        </code></pre>
      </div>
    </astro-island>`

    const markdown = render(content)

    expect(markdown).toContain("**Request**")
    expect(markdown).toContain(
      "```bash\ncurl https://ntumods.com\n\n  -H 'Accept: application/json'\n```"
    )
  })

  it("defaults a language-less code block to text", () => {
    const content = document.createElement("main")
    content.innerHTML = `<div data-slot="code-block"><pre><code><span data-slot="code-block-line"><span data-slot="code-block-line-content">plain</span></span></code></pre></div>`

    expect(render(content)).toContain("```text\nplain\n```")
  })
})

describe("splitCardLinks", () => {
  it("separates card grids into blocks instead of gluing links", () => {
    const content = document.createElement("main")
    content.innerHTML = `<div class="grid gap-3">
      <a href="/developers/quickstart" class="bg-muted rounded-2xl">
        <span><span class="block text-base font-semibold">Quickstart</span><span class="block text-sm">Make your first request</span></span>
      </a>
      <a href="/developers/api" class="bg-muted rounded-2xl">
        <span><span class="block text-base font-semibold">API</span><span class="block text-sm">REST API reference</span></span>
      </a>
    </div>
    <div class="grid gap-3">
      <a href="/developers/mcp/claude-desktop" class="bg-muted rounded-2xl"><span class="text-sm font-semibold">Claude Desktop</span></a>
      <a href="/developers/mcp/chatgpt-codex" class="bg-muted rounded-2xl"><span class="text-sm font-semibold">ChatGPT &amp; Codex</span></a>
    </div>`

    splitCardLinks({ document, content })
    const markdown = render(content)

    expect(markdown).toMatch(
      /\[Quickstart\]\([^)]+\)\n\nMake your first request/
    )
    expect(markdown).toMatch(/\[API\]\([^)]+\)\n\nREST API reference/)
    expect(markdown).toMatch(
      /\[Claude Desktop\]\([^)]+\)\n\n\[ChatGPT & Codex\]\([^)]+\)/
    )
    expect(markdown).not.toMatch(/\)\[/)
  })
})

describe("markdownTable", () => {
  it("keeps inline code backticks while escaping pipes and newlines", () => {
    const table = markdownTable(
      ["Field", "Type", "Description"],
      [
        [
          "labels",
          "string",
          "Labels such as `CORE`, `GLOAD` or `MLOAD`. A | pipe\nwrapped `year_semester`."
        ]
      ]
    )

    expect(table).toContain(
      "Labels such as `CORE`, `GLOAD` or `MLOAD`. A \\| pipe wrapped `year_semester`."
    )
    expect(table).not.toContain("\\`CORE\\`")
  })
})

import { MCP_CLIENTS } from "@/lib/developers/mcp-clients"

// The pages of the developer docs, in nav order. DevDocsLayout renders the
// side tree (and the phone tabs) from this, and the overview page renders its
// cards from it. `group` is the heading the page sits under in the tree.
export const DEV_PAGES = [
  {
    group: "Get started",
    href: "/developers",
    label: "Overview",
    description:
      "Start here: what the API offers, who it is for and the terms of use."
  },
  {
    group: "Get started",
    href: "/developers/quickstart",
    label: "Quickstart",
    description: "Make your first request in a minute, with curl or fetch."
  },
  {
    group: "Community",
    href: "/developers/github",
    label: "GitHub",
    description: "Explore the source code, open an issue or star the project."
  },
  {
    group: "Community",
    href: "/developers/github/first-contribution",
    label: "Your first contribution",
    description:
      "Set up the project, pick a small task and open your first pull request."
  },
  {
    group: "MCP",
    href: "/developers/mcp",
    label: "Overview",
    description:
      "What the MCP server offers and how to add it to your assistant."
  },
  {
    group: "MCP",
    href: "/developers/mcp/tools",
    label: "MCP tools",
    description:
      "Every tool the server exposes, how to call one and what each returns."
  },
  {
    group: "MCP",
    href: "/developers/mcp/limits",
    label: "Limits and errors",
    description: "Rate limits, response sizes and what each error code means."
  },
  {
    group: "MCP",
    href: "/developers/mcp/troubleshooting",
    label: "Troubleshooting",
    description:
      "Fix a connection that fails or a tool that returns no results."
  },
  {
    group: "Build with the data",
    href: "/developers/freshness",
    label: "Data freshness",
    description:
      "When the data last changed, how often it refreshes and how long copies are kept."
  },
  {
    group: "Build with the data",
    href: "/developers/api",
    label: "API reference",
    description:
      "Every endpoint and JSON file for modules, class indexes, exams and vacancies."
  },
  {
    group: "Build with the data",
    href: "/developers/data",
    label: "Data model",
    description:
      "How modules, offerings, indexes, exams and vacancies relate to each other."
  },
  {
    group: "Build with the data",
    href: "/developers/status",
    label: "Status and limits",
    description:
      "Service status, uptime, rate limits and cache lifetimes at a glance."
  },
  {
    group: "Build with the data",
    href: "/developers/discovery",
    label: "AI discovery files",
    description:
      "OpenAPI, llms.txt, robots.txt and other files that help tools find the data."
  },
  {
    group: "WebMCP",
    href: "/developers/webmcp",
    label: "Overview",
    description:
      "Early preview: browser tools that let an assistant work on your saved plans."
  },
  {
    group: "WebMCP",
    href: "/developers/webmcp/try",
    label: "Try it",
    description:
      "Test WebMCP tools in your browser and see what an assistant can do."
  },
  {
    group: "WebMCP",
    href: "/developers/webmcp/tools",
    label: "WebMCP tools",
    description:
      "The browser tools available in the preview and what each one can change."
  }
] as const

// The developer side nav. "Adding to" stands for the MCP client pages, which
// DevNav fills in from MCP_CLIENTS. A link may have `children`, shown as a
// collapsible group under the parent (the parent stays a real page link).
type NavLink = {
  href: string
  label: string
  children?: { href: string; label: string }[]
}
type NavItem = NavLink | { clients: true } | { subheading: string }
type NavSection = { title: string; badge?: string; items: NavItem[] }

export const DEV_NAV: NavSection[] = [
  {
    title: "Get started",
    items: [
      { href: "/developers", label: "Overview" },
      { href: "/developers/quickstart", label: "Quickstart" }
    ]
  },
  {
    title: "Community",
    items: [
      { href: "/developers/github", label: "GitHub" },
      {
        href: "/developers/github/first-contribution",
        label: "Your first contribution"
      }
    ]
  },
  {
    title: "MCP",
    items: [
      { href: "/developers/mcp", label: "Overview" },
      { clients: true },
      {
        href: "/developers/mcp/tools",
        label: "MCP tools",
        children: [
          {
            href: "/developers/mcp/tools/reference",
            label: "Tool reference"
          },
          {
            href: "/developers/mcp/tools/call",
            label: "Call a tool yourself"
          }
        ]
      },
      { href: "/developers/mcp/limits", label: "Limits and errors" },
      { href: "/developers/mcp/troubleshooting", label: "Troubleshooting" }
    ]
  },
  {
    title: "Build with the data",
    items: [
      { href: "/developers/freshness", label: "Data freshness" },
      {
        href: "/developers/api",
        label: "API reference",
        children: [
          { href: "/developers/api/modules", label: "Module API" },
          { href: "/developers/api/vacancies", label: "Vacancies API" },
          { href: "/developers/api/files", label: "JSON files" }
        ]
      },
      { href: "/developers/data", label: "Data model" },
      { href: "/developers/status", label: "Status and limits" },
      { href: "/developers/discovery", label: "AI discovery files" }
    ]
  },
  {
    title: "WebMCP",
    badge: "Preview",
    items: [
      { href: "/developers/webmcp", label: "Overview" },
      { href: "/developers/webmcp/try", label: "Try it" },
      {
        href: "/developers/webmcp/tools",
        label: "WebMCP tools",
        children: [
          { href: "/developers/webmcp/tools/data", label: "Read data" },
          {
            href: "/developers/webmcp/tools/plans",
            label: "Timetable, plans and grades"
          }
        ]
      }
    ]
  }
]

/**
 * Every link in the side nav, in order, including nested children. Used for the
 * phone page label, the markdown build and the sibling page map.
 */
export const DEV_LINKS = DEV_NAV.flatMap((section) => section.items).flatMap(
  (item) =>
    "href" in item
      ? [
          { href: item.href, label: item.label },
          ...(item.children ?? []).map(({ href, label }) => ({ href, label }))
        ]
      : []
)

type NavEntry = {
  href: string
  label: string
  section: string
  parent?: { href: string; label: string }
}

// Side nav order with the generated MCP client pages spliced in, and parent
// links kept for breadcrumbs.
const NAV_ENTRIES: NavEntry[] = DEV_NAV.flatMap((section) => {
  const entries: NavEntry[] = []
  for (const item of section.items) {
    if ("clients" in item) {
      for (const client of MCP_CLIENTS) {
        entries.push({
          href: `/developers/mcp/${client.id}`,
          label: client.label,
          section: section.title
        })
      }
      continue
    }
    if ("subheading" in item) continue
    entries.push({
      href: item.href,
      label: item.label,
      section: section.title
    })
    for (const child of item.children ?? []) {
      entries.push({
        href: child.href,
        label: child.label,
        section: section.title,
        parent: { href: item.href, label: item.label }
      })
    }
  }
  return entries
})

export interface DevNavContext {
  currentLabel: string
  breadcrumbs: { label: string; href?: string }[]
  prev?: { label: string; href: string }
  next?: { label: string; href: string }
}

/** Labels, breadcrumbs and sibling links for a developer docs path. */
export const getDevNavContext = (path: string): DevNavContext => {
  const index = NAV_ENTRIES.findIndex((entry) => entry.href === path)
  if (index === -1) {
    return { currentLabel: "Menu", breadcrumbs: [] }
  }

  const entry = NAV_ENTRIES[index]
  const breadcrumbs: { label: string; href?: string }[] =
    entry.href === "/developers"
      ? [{ label: entry.label }]
      : [
          { label: entry.section },
          ...(entry.parent
            ? [{ label: entry.parent.label, href: entry.parent.href }]
            : []),
          { label: entry.label }
        ]

  const toLink = (item: NavEntry | undefined) =>
    item ? { label: item.label, href: item.href } : undefined

  return {
    currentLabel: entry.label,
    breadcrumbs,
    prev: toLink(NAV_ENTRIES[index - 1]),
    next: toLink(NAV_ENTRIES[index + 1])
  }
}

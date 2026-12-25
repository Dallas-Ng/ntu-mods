import {
  LANDING_PAGES,
  LANDING_SEMESTER_LABEL,
  getLandingPage
} from "../../src/config/landing-pages.ts"
import { siteConfig } from "../../src/config/site.ts"
import { MCP_CLIENTS } from "../../src/lib/developers/mcp-clients.ts"
import { DEV_LINKS } from "../../src/lib/developers/pages.ts"
import { formatCount } from "../../src/lib/format.ts"
import { escapeMarkdown, markdownTable } from "../../src/lib/markdown/format.ts"
import { getModuleLabels, isBde } from "../../src/lib/module-labels.ts"
import { getModuleUrl } from "../../src/lib/module-url.ts"
import {
  getLandingChildren,
  getLandingModules
} from "../../src/lib/server/landing-data.ts"
import { calendar, changelog, modules } from "./catalogues.mjs"
import { apiReference, exams } from "./data.mjs"
import {
  discardIslands,
  island,
  listLinks,
  remove,
  select,
  splitCardLinks,
  stripHeadingPermalinks
} from "./html.mjs"

function landing(context) {
  const demo = island(context.content, "landing-demo")
  demo?.closest("section")?.remove()
  discardIslands(context, ["landing-showcase"])
  splitCardLinks(context)
}

/**
 * BDE and topic landing pages.
 *
 * Their HTML body is the page config plus an interactive island, so the
 * Markdown is rebuilt from the same config and data instead of read back from
 * the DOM. That also keeps the table complete: the HTML only shows the first 50
 * module rows until "Show more" is pressed.
 */
async function landingPage(context) {
  const { page, url } = context
  const config = getLandingPage(page)
  if (!config) throw new Error(`No landing page config for ${page}`)

  const [data, childPages] = await Promise.all([
    getLandingModules(config),
    getLandingChildren(config.path)
  ])

  // A hub lists its child pages instead of modules, busiest first.
  const isHub = config.hub === true
  const children = isHub
    ? [...childPages].sort((a, b) => b.count - a.count)
    : childPages
  const count = isHub ? children.length : data.count

  // Landing pages and the catalogue are exported as Markdown too. Module pages
  // keep their HTML URL, as they do in the exam and module renderers.
  const pageUrl = (path) => new URL(`${path}.md`, url).href

  const rows = data.modules.map((module) => [
    `[${escapeMarkdown(module.code)}](${new URL(getModuleUrl(module.code), url).href})`,
    module.title,
    module.au?.replace(/\.0$/, "") ?? "",
    [
      // Every row on a BDE page is one, so only the other pages need to say so.
      !page.startsWith("/bde") && isBde(module) && "BDE",
      ...getModuleLabels(module).map((label) => label.label)
    ]
      .filter(Boolean)
      .join(", ")
  ])

  return [
    `# ${escapeMarkdown(config.title)}`,
    `${formatCount(count)} ${config.countNoun} in ${LANDING_SEMESTER_LABEL}. ${escapeMarkdown(config.subtitleTail)}`,
    config.intro.map(escapeMarkdown).join("\n\n"),
    children.length
      ? [
          `## ${escapeMarkdown(
            isHub ? config.listHeading : "Popular starting points"
          )}`,
          children
            .map(
              ({ page: child, count }) =>
                `- [${escapeMarkdown(child.name)}](${pageUrl(child.path)}): ${escapeMarkdown(child.summary)} ${formatCount(count)} modules.`
            )
            .join("\n")
        ].join("\n\n")
      : "",
    isHub
      ? ""
      : [
          `## ${escapeMarkdown(config.listHeading)}`,
          rows.length
            ? markdownTable(["Module", "Title", "AU", "Labels"], rows, {
                formattedColumns: [0]
              })
            : "No modules are listed for this semester."
        ].join("\n\n"),
    config.faqs.length
      ? [
          "## Questions",
          config.faqs
            .map(
              (faq) =>
                `### ${escapeMarkdown(faq.question)}\n\n${escapeMarkdown(faq.answer)}`
            )
            .join("\n\n")
        ].join("\n\n")
      : "",
    [
      "## Keep reading",
      config.related
        .map(
          (link) => `- [${escapeMarkdown(link.label)}](${pageUrl(link.href)})`
        )
        .join("\n")
    ].join("\n\n"),
    `Data from NTU's class schedule and exam timetable for ${LANDING_SEMESTER_LABEL}. Counts change when the site is rebuilt.`
  ]
    .filter(Boolean)
    .join("\n\n")
}

function timetable(context) {
  discardIslands(context, ["timetable-page-content"])
  context.append.push(
    "## Open the planner\n\n[Build an NTU timetable](" +
      new URL("/timetable", context.url).href +
      ")."
  )
  splitCardLinks(context)
}

function campusMap(context) {
  discardIslands(context, ["maps-page-content"])
  context.append.push(
    "## Open the map\n\n[Search venues and get walking directions](" +
      context.url.href +
      ")."
  )
}

function sharedTimetable({ url }) {
  return `# Shared NTU timetable

Open the original share link in a browser to view the plan. You can copy a shared plan into your own timetable to edit it.

[Start a new timetable](${new URL("/timetable.md", url).href}).`
}

function wallpaper({ url }) {
  return `# NTU timetable wallpaper maker

Add modules in the [timetable planner](${new URL("/timetable.md", url).href}), then open the [wallpaper maker](${url.href}) in the same browser. Move and resize the timetable, hide the controls, then take a screenshot to use as your wallpaper.

The wallpaper maker uses the timetable saved in your browser. It does not download an image file.`
}

function feedback(context) {
  discardIslands(context, ["feedback-card"])
  context.append.push(
    `## Send feedback\n\n[Open the feedback form](${context.url.href}). You can include an email address for a reply.`
  )
}

function debug(context) {
  discardIslands(context, ["debug-content"])
  context.append.push(
    `Open the [debug page](${context.url.href}) in your browser to inspect local data. Resetting clears all local timetable data.`
  )
}

function gradeTool(component, instructions) {
  return (context) => {
    discardIslands(context, [component])
    splitCardLinks(context)
    context.append.push(
      `## How to use it\n\n${instructions}\n\n[Open the tool](${context.url.href}).`
    )
  }
}

function programmeAuRequirements(context) {
  remove(context.content, "astro-island")
  splitCardLinks(context)
  context.append.push(
    `Choose your programme to see its Core, Major PE, ICC, BDE and total AU requirements for the AY2026-27 Year 1 intake. Earlier cohorts should use the [Degree Audit Checker](${new URL("/tools/degree-audit", context.url).href}) or read the [Degree Audit guide](${new URL("/articles/ntu-degree-audit-guide", context.url).href}).\n\n[Open the programme AU requirements tool](${context.url.href}).`
  )
}

function compareProgrammes(context) {
  remove(context.content, "astro-island")
  splitCardLinks(context)
  context.append.push(
    `Choose up to three programmes to compare total AUs, Core, Major PE, ICC, BDE budget, whether a 15 AU minor fits and typical year-by-year loads for the AY2026-27 Year 1 intake.\n\n[Open the programme comparison tool](${context.url.href}).`
  )
}

function degreeAudit(context) {
  remove(context.content, "astro-island")
  splitCardLinks(context)
  context.append.push(
    `Upload your NTU Degree Audit or official transcript PDF to see completed and remaining AUs across Core, ICC and BDE buckets for any batch. Everything runs in your browser and nothing is uploaded.\n\n[Open the Degree Audit Checker](${context.url.href}).`
  )
}

function article(context) {
  discardIslands(context, ["article-toc", "article-view-tracker"])
  splitCardLinks(context)
}

function articleCatalogue(context) {
  for (const title of select(context.content, 'a[href^="/articles/"] h2')) {
    const metadata = title.previousElementSibling
    if (!metadata || metadata.tagName !== "DIV") continue
    metadata.textContent = Array.from(metadata.children, (item) =>
      item.textContent.trim()
    )
      .filter(Boolean)
      .join(" · ")
    title.parentNode.insertBefore(metadata, title.nextSibling)
  }
  splitCardLinks(context)
}

function sitemap(context) {
  const { document, content } = context
  remove(content, 'a[href^="#modules-"]')
  for (const group of select(content, 'section[id^="modules-"]')) {
    listLinks(document, select(group, 'a[href^="/mods/"]'))
  }
  splitCardLinks(context)
}

function studentLinks(context) {
  stripHeadingPermalinks(context.content)
  splitCardLinks(context)
}

function tools(context) {
  discardIslands(context, ["tools-grid"])
  splitCardLinks(context)
  context.append.push("## Tools")
  for (const tool of siteConfig.tools) {
    const target = new URL(tool.href, context.url)
    target.pathname += ".md"
    context.append.push(`### [${tool.name}](${target.href})\n\n${tool.desc}`)
    if (tool.guide && tool.guide.href !== tool.href) {
      context.append.push(
        `[${tool.guide.label}](${new URL(tool.guide.href, context.url).href})`
      )
    }
  }
}

function developerDocs(context) {
  discardIslands(context, [
    "article-toc",
    "side-nav-drawer",
    "assistant-preview",
    "github-stars"
  ])
  // The hash icon is a visual permalink. Keep the heading text and let
  // Markdown consumers generate their own heading anchors. Term tooltips and
  // the docs layout chrome (breadcrumbs, previous and next) are visual only.
  remove(context.content, "[data-term-tooltip], [data-doc-chrome]")
  stripHeadingPermalinks(context.content)
  splitCardLinks(context)
}

async function developerReference(context) {
  developerDocs(context)
  await apiReference(context)
}

// Ordered FAQ and policy prose already has semantic section markup. Giving
// it an explicit profile keeps a new interactive page from silently using it.
function prose({ content }) {
  remove(content, "form")
}

const pages = new Map([
  ...LANDING_PAGES.map(({ path }) => [path, landingPage]),
  ...DEV_LINKS.map(({ href }) => [href, developerDocs]),
  ...MCP_CLIENTS.map(({ id }) => [`/developers/mcp/${id}`, developerDocs]),
  ["/", landing],
  ["/ai-instructions", prose],
  ["/articles", articleCatalogue],
  ["/calendar", calendar],
  ["/changelog", changelog],
  ["/debug", debug],
  ["/developers/api", developerReference],
  ["/developers/api/modules", developerReference],
  ["/developers/api/vacancies", developerReference],
  ["/developers/api/files", developerReference],
  ["/developers/data", developerDocs],
  ["/developers/discovery", developerReference],
  ["/exams", exams],
  ["/faq", prose],
  ["/feedback", feedback],
  ["/index-swap/telegram", prose],
  ["/links", studentLinks],
  ["/maps", campusMap],
  ["/mods", modules],
  ["/privacy", prose],
  ["/screenshot", wallpaper],
  ["/share", sharedTimetable],
  ["/sitemap", sitemap],
  ["/terms", prose],
  ["/timetable", timetable],
  ["/tools", tools],
  ["/tools/au-requirements", programmeAuRequirements],
  ["/tools/compare-programmes", compareProgrammes],
  ["/tools/degree-audit", degreeAudit],
  [
    "/tools/cgpa-planner",
    gradeTool(
      "cgpa-planner",
      "Enter your CGPA and completed and remaining letter-graded academic units, or import a transcript. Pick an honours class to see the average grade you need."
    )
  ],
  [
    "/tools/fgo-optimiser",
    gradeTool(
      "fgo-optimiser",
      "Import your transcript or Degree Audit, choose the applicable Flexible Grading Option quota, and run Auto-optimise. Review the selected courses and projected CGPA before applying through NTU."
    )
  ]
])

export function renderPage(context) {
  const { page } = context
  const render =
    pages.get(page) ?? (/^\/articles\/[^/]+$/.test(page) ? article : undefined)
  if (!render) throw new Error(`No Markdown renderer for ${page}`)
  return render(context)
}

// /.well-known/ai-catalog.json: a machine-readable list of what an AI agent
// can use on this site. Format: https://github.com/Agent-Card/ai-catalog
// (specVersion 1.0, entries typed by `type`, each with `url` or inline `data`).

import { siteConfig } from "@/config/site"
import {
  OPEN_DATA_FILES,
  PUBLIC_SURFACES,
  type AiCatalogDataFileId
} from "@/lib/developers/surfaces"
import { getLatestProgrammeAuCohort } from "@/lib/programme-au"

export interface AiCatalogInput {
  /** Latest semester with class data, e.g. "2026_2". */
  indexSemester: string
  /** Latest semester with exam data, if any. */
  examSemester: string | null
  updatedAt: string
}

export const WEBMCP_MEDIA_TYPE = "application/webmcp-tools+json"

export function buildAiCatalog({
  indexSemester,
  examSemester,
  updatedAt
}: AiCatalogInput) {
  const abs = (path: string) => `${siteConfig.url}${path}`
  const publisher = new URL(siteConfig.url).hostname
  const programmeAu = getLatestProgrammeAuCohort()
  const entry = (
    identifier: string,
    type: string,
    path: string,
    displayName: string,
    description: string,
    tags: readonly string[],
    representativeQueries: readonly string[]
  ) => ({
    identifier: `urn:air:${publisher}:catalog:${identifier}`,
    displayName,
    type,
    url: abs(path),
    description,
    tags: [...tags],
    representativeQueries: [...representativeQueries],
    updatedAt
  })

  const surfaceEntries = PUBLIC_SURFACES.flatMap((surface) =>
    surface.aiCatalog
      ? [
          entry(
            surface.aiCatalog.id,
            surface.aiCatalog.type,
            surface.aiCatalog.examplePath,
            surface.aiCatalog.displayName,
            surface.aiCatalog.description,
            surface.aiCatalog.tags,
            surface.aiCatalog.representativeQueries
          )
        ]
      : []
  )

  const datasetResolvers: Record<
    AiCatalogDataFileId,
    { path: string; displayName: string; description: string } | null
  > = {
    modules: {
      path: "/data/api/modules.json",
      displayName: "All NTU modules",
      description:
        "Every module NTUMods knows about since AY2014 with code, title, AU, school, categories and whether it is offered this semester."
    },
    indexes: {
      path: `/data/api/indexes/${indexSemester}.json`,
      displayName: "Class indexes, latest semester",
      description:
        "Every class index for the latest semester, keyed by module code then index, with day, time, venue and class type. Replace the semester in the path (for example 2026_1) for earlier ones."
    },
    exams: examSemester
      ? {
          path: `/data/api/exams/${examSemester}.json`,
          displayName: "Exam timetable, latest semester",
          description:
            "Exam date, start and end time and duration by module code. Venues are not published in this data."
        }
      : null,
    calendar: {
      path: "/data/api/calendar.json",
      displayName: "NTU academic calendar dataset",
      description:
        "Academic year and semester dates, teaching weeks, breaks, exams and holidays. For individual module exam dates, use the exam timetable."
    },
    "programme-au": {
      path: `/data/api/programme-au/${programmeAu.cohort}.json`,
      displayName: `NTU programme AU requirements, ${programmeAu.label}`,
      description:
        "Academic unit requirements for every NTU degree programme in the latest cohort, with footnotes, totals and year-by-year breakdowns. Replace the cohort in the path for earlier cohorts listed in cohorts.json."
    }
  }

  const datasetEntries = OPEN_DATA_FILES.flatMap((file) => {
    if (!file.aiCatalog) return []
    const resolved = datasetResolvers[file.id]
    if (!resolved) return []
    return [
      entry(
        file.aiCatalog.id,
        "application/json",
        resolved.path,
        resolved.displayName,
        resolved.description,
        file.aiCatalog.tags,
        file.aiCatalog.representativeQueries
      )
    ]
  })

  return {
    specVersion: "1.0",
    host: {
      displayName: siteConfig.name,
      identifier: siteConfig.url,
      documentationUrl: abs("/ai-instructions"),
      logoUrl: abs("/logo.png")
    },
    entries: [
      entry(
        "webmcp-tools",
        WEBMCP_MEDIA_TYPE,
        "/.well-known/webmcp.json",
        "NTUMods WebMCP tools",
        "Tools the site registers with WebMCP (document.modelContext) in supporting browsers: search modules, read indexes, vacancies, exams and programme AU requirements, build and generate timetables, export to calendar, plan CGPA and optimise FGO. This file lists their names and input schemas; calling them needs a browser tab on ntumods.com.",
        ["webmcp", "tools", "timetable", "ntu"],
        [
          "How can I build an NTU timetable with an in-browser assistant?",
          "Which WebMCP tools can export my NTUMods timetable?"
        ]
      ),
      ...surfaceEntries,
      entry(
        "llms-txt",
        "text/plain",
        "/llms.txt",
        "NTUMods llms.txt",
        "Site summary and page index for language models, following the llms.txt convention.",
        ["llms.txt", "documentation"],
        [
          "Where is the NTUMods llms.txt site index?",
          "Where can a language model find a plain-text guide to NTUMods?"
        ]
      ),
      entry(
        "llms-md",
        "text/markdown",
        "/llms.md",
        "NTUMods llms.md",
        "The same summary as llms.txt, served as Markdown.",
        ["llms.txt", "documentation"],
        [
          "Where can I get the NTUMods site summary in Markdown?",
          "Which NTUMods pages are available for AI assistants to reference?"
        ]
      ),
      entry(
        "ai-instructions",
        "text/html",
        "/ai-instructions",
        "NTUMods reference for AI systems",
        "Long-form reference: what NTUMods does and does not do, NTU terminology (STARS, index, AU, BDE), and guidance on citing it.",
        ["documentation", "ntu"],
        [
          "What do STARS, AU and BDE mean at NTU?",
          "How should an AI assistant cite NTUMods?"
        ]
      ),
      ...datasetEntries,
      entry(
        "academic-calendar-feed",
        "text/calendar",
        "/calendar.ics",
        "NTU academic calendar subscription",
        "Public iCalendar feed for NTU academic dates. Suitable for subscribing in calendar apps.",
        ["calendar", "icalendar", "ntu"],
        [
          "Can I subscribe to the NTU academic calendar?",
          "Where is the NTU calendar ICS feed?"
        ]
      ),
      entry(
        "campus-map",
        "text/html",
        "/maps",
        "NTU campus map",
        "Interactive campus map for finding buildings, teaching venues, halls and food. Includes indoor floor plans where available and walking directions. Use a browser to search the map.",
        ["maps", "venues", "ntu"],
        [
          "Where is this NTU tutorial room?",
          "How do I walk between two NTU buildings?"
        ]
      ),
      entry(
        "cgpa-planner",
        "text/html",
        "/tools/cgpa-planner",
        "NTU CGPA planner",
        "Browser-based CGPA projections and honours targets. Agents can call calculate_cgpa_targets and project_cgpa on the MCP server or via WebMCP using grade summaries. The planner processes transcript PDFs locally.",
        ["cgpa", "grades", "ntu"],
        [
          "What grades do I need for Distinction?",
          "What will my CGPA be if I average a B+?"
        ]
      ),
      entry(
        "fgo-optimiser",
        "text/html",
        "/tools/fgo-optimiser",
        "NTU FGO optimiser",
        "Browser-based Flexible Grading Option optimisation. Agents can call get_fgo_rules and optimise_fgo on the MCP server or via WebMCP with numeric module summaries and the applicable quota. The optimiser processes transcript PDFs locally.",
        ["fgo", "cgpa", "ntu"],
        [
          "Which eligible modules should I use FGO on?",
          "How would FGO change my CGPA within my quota?"
        ]
      ),
      entry(
        "degree-audit",
        "text/html",
        "/tools/degree-audit",
        "NTU Degree Audit Checker",
        "Browser-based Degree Audit and transcript progress checker. Upload a Degree Audit or transcript PDF to see completed AUs across Core, ICC and BDE buckets, compared against AY2026-27 intake targets (earlier batches should confirm target totals in their official Degree Audit). Files are processed locally.",
        ["degree audit", "au", "grades", "ntu"],
        [
          "Which Core, ICC and BDE requirements do I still need to clear?",
          "How many AUs have I completed towards graduation?"
        ]
      ),
      entry(
        "compare-programmes",
        "text/html",
        "/tools/compare-programmes",
        "Compare NTU programmes",
        "Side-by-side comparison of up to three NTU degree programmes for the AY2026-27 Year 1 intake. Shows total AUs, Core, Major PE, ICC, BDE budget, whether a 15 AU minor fits and typical year-by-year loads.",
        ["programmes", "au", "degree", "ntu"],
        [
          "Compare NTU Computer Science and DSAI AU requirements.",
          "Which NTU programmes leave room for a 15 AU minor?"
        ]
      )
    ]
  }
}

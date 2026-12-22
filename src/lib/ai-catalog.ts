// /.well-known/ai-catalog.json: a machine-readable list of what an AI agent
// can use on this site. Format: https://github.com/Agent-Card/ai-catalog
// (specVersion 1.0, entries typed by `type`, each with `url` or inline `data`).

import { siteConfig } from "@/config/site"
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
    tags: string[],
    representativeQueries: string[]
  ) => ({
    identifier: `urn:air:${publisher}:catalog:${identifier}`,
    displayName,
    type,
    url: abs(path),
    description,
    tags,
    representativeQueries,
    updatedAt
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
      entry(
        "mcp-server",
        "application/mcp-server-card+json",
        "/mcp/server-card",
        "NTUMods MCP server",
        "Connection details for the public, read-only MCP server. It provides tools to list semesters, search modules, and read module records, class indexes, vacancies, exams and programme AU requirements (get_programme_au).",
        ["mcp", "tools", "modules", "ntu"],
        [
          "How do I connect an MCP client to NTUMods?",
          "Which MCP tools can look up NTU module prerequisites?"
        ]
      ),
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
      entry(
        "module-api",
        "application/json",
        "/api/modules/SC1003",
        "Module record API",
        "GET /api/modules/{code} returns one NTU module as JSON: description, AU, prerequisites, exclusions, restrictions and exam. The URL shown is an example; replace SC1003 with any module code. No authentication, CORS open, read-only. Please cache responses and keep to a modest request rate; excessive use returns 429 with a Retry-After header.",
        ["api", "modules", "ntu"],
        [
          "How do I fetch the NTU SC1003 module record as JSON?",
          "Where can I look up the prerequisites and exclusions for an NTU module by code?"
        ]
      ),
      entry(
        "vacancies-api",
        "application/json",
        "/api/vacancies",
        "Index vacancies API",
        "GET /api/vacancies returns index vacancies and waitlist lengths for every NTU module in the active registration semester as JSON, refreshed from NTU's public vacancy page. No authentication, CORS open, read-only. Numbers can lag STARS.",
        ["api", "vacancies", "stars", "ntu"],
        [
          "How many vacancies and waitlisted students does SC1003 have?",
          "Where can I fetch NTU class index vacancy counts as JSON?"
        ]
      ),
      entry(
        "programme-au-api",
        "application/json",
        "/api/programme-au",
        "Programme AU requirements API",
        "GET /api/programme-au returns NTU programme AU requirements by cohort as JSON, with totals and year-by-year breakdowns. Filter by cohort, query, category or noPhysics, or pass id for one programme. The AI tools expose the same data as get_programme_au. No authentication, CORS open, read-only. Please cache responses and keep to a modest request rate; excessive use returns 429 with a Retry-After header.",
        ["api", "programmes", "au", "ntu"],
        [
          "What are the AU requirements for the NTU Aerospace Engineering programme?",
          "How many core and BDE AUs does an NTU Accountancy degree need?"
        ]
      ),
      entry(
        "programme-au-dataset",
        "application/json",
        `/data/api/programme-au/${programmeAu.cohort}.json`,
        `NTU programme AU requirements, ${programmeAu.label}`,
        "Academic unit requirements for every NTU degree programme in the latest cohort, with footnotes, totals and year-by-year breakdowns. Replace the cohort in the path for earlier cohorts listed in cohorts.json.",
        ["dataset", "programmes", "au", "ntu"],
        [
          "Where can I download the NTU programme AU requirements dataset?",
          "Which dataset lists AU requirements by NTU degree programme and year?"
        ]
      ),
      entry(
        "modules-dataset",
        "application/json",
        "/data/api/modules.json",
        "All NTU modules",
        "Every module NTUMods knows about since AY2014 with code, title, AU, school, categories and whether it is offered this semester.",
        ["dataset", "modules", "ntu"],
        [
          "Where can I download the full NTU module catalogue?",
          "How do I get module codes, titles and academic units in bulk?"
        ]
      ),
      entry(
        "indexes-dataset",
        "application/json",
        `/data/api/indexes/${indexSemester}.json`,
        "Class indexes, latest semester",
        "Every class index for the latest semester, keyed by module code then index, with day, time, venue and class type. Replace the semester in the path (for example 2026_1) for earlier ones.",
        ["dataset", "timetable", "ntu"],
        [
          "Where can I download this semester's NTU class indexes?",
          "Which dataset lists NTU class times and venues by module and index?"
        ]
      ),
      entry(
        "academic-calendar",
        "application/json",
        "/data/api/calendar.json",
        "NTU academic calendar dataset",
        "Academic year and semester dates, teaching weeks, breaks, exams and holidays. For individual module exam dates, use the exam timetable.",
        ["dataset", "calendar", "ntu"],
        ["When is recess week at NTU?", "What are the NTU semester dates?"]
      ),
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
        "Browser-based CGPA projections and honours targets. In-browser agents can call calculate_cgpa_targets and project_cgpa via WebMCP using grade summaries. The planner processes transcript PDFs locally.",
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
        "Browser-based Flexible Grading Option optimisation. In-browser agents can call optimise_fgo via WebMCP with numeric module summaries and the applicable quota. The optimiser processes transcript PDFs locally.",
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
      ),
      ...(examSemester
        ? [
            entry(
              "exams-dataset",
              "application/json",
              `/data/api/exams/${examSemester}.json`,
              "Exam timetable, latest semester",
              "Exam date, start and end time and duration by module code. Venues are not published in this data.",
              ["dataset", "exams", "ntu"],
              [
                "Where can I download the latest NTU exam timetable as JSON?",
                "Which dataset lists exam dates and durations by NTU module code?"
              ]
            )
          ]
        : [])
    ]
  }
}

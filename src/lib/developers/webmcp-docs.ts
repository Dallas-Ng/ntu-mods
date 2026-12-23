// What the WebMCP docs pages show, derived from the same tool list the site
// registers and publishes at /.well-known/webmcp.json, so the pages cannot
// disagree with the browser.

import { WEBMCP_TOOLS } from "@/lib/webmcp/definitions"

const GROUPS: [string, string[]][] = [
  ["Orientation", ["get_site_info", "get_current_page", "navigate_to"]],
  [
    "Module, index and exam data",
    [
      "list_semesters",
      "search_modules",
      "get_module",
      "get_module_indexes",
      "get_vacancies",
      "find_compatible_indexes",
      "get_exam",
      "list_exams",
      "get_programme_au",
      "check_degree_progress",
      "get_academic_calendar"
    ]
  ],
  [
    "Your timetable",
    [
      "get_timetable",
      "list_plans",
      "add_module_to_timetable",
      "import_modules",
      "remove_module_from_timetable",
      "set_module_index",
      "set_module_lock",
      "switch_plan",
      "clear_plan",
      "add_custom_block",
      "remove_custom_block"
    ]
  ],
  [
    "Generation",
    [
      "get_generation_config",
      "update_generation_config",
      "generate_timetables",
      "plan_timetable"
    ]
  ],
  [
    "Share, export and favourites",
    [
      "get_share_link",
      "load_shared_timetable",
      "export_calendar_ics",
      "list_favourites",
      "set_favourite"
    ]
  ],
  [
    "Grades",
    ["calculate_cgpa_targets", "project_cgpa", "get_fgo_rules", "optimise_fgo"]
  ],
  ["Page-specific", ["get_current_module"]]
]

// Human-written summaries for the docs pages. The raw descriptions in
// definitions.ts are instructions for the assistant, so they stay out of the
// student-facing pages. Every tool must have an entry here: the build throws
// if a new tool is added without one.
export const HUMAN_TOOL_SUMMARIES: Record<string, string> = {
  get_site_info:
    "Explains what NTUMods is, what each page does and the limits of its data.",
  get_current_page:
    "Tells you which NTUMods page you are viewing and which module it covers.",
  navigate_to: "Opens another page on NTUMods in your current tab.",
  list_semesters:
    "Lists every semester with data, newest first, and names the current one.",
  search_modules:
    "Finds modules by code, title, topic, school, AU value and other filters.",
  get_module:
    "Shows the full record for one module, including its description, prerequisites, restrictions and semesters offered.",
  get_module_indexes:
    "Lists every class index for a module with its timeslots and venues.",
  get_vacancies:
    "Shows NTU's latest vacancy and waitlist counts for each class index of a module.",
  find_compatible_indexes:
    "Shows which indexes of a module fit your saved plan and which clash.",
  get_exam:
    "Gives the exam date, start time, end time and duration for one module.",
  list_exams: "Lists exams for a semester by search text or date.",
  get_programme_au:
    "Shows NTU programme AU requirements by cohort, with totals and year-by-year breakdowns, including an option for students without A Level Physics.",
  check_degree_progress:
    "Works out the AU you still need in each category from the AU you have completed.",
  get_academic_calendar:
    "Tells you the current teaching week, semester dates, recess, exams and holidays.",
  plan_timetable:
    "Builds clash-free timetables from a list of modules without touching your saved plans.",
  get_fgo_rules:
    "Explains how the Flexible Grading Option (FGO, formerly S/U) works.",
  get_timetable:
    "Shows your saved plan, including modules, indexes, custom blocks, total AU and clashes.",
  list_plans: "Summarises all five saved plans and says which one is active.",
  add_module_to_timetable:
    "Adds a module to a plan and picks a clash-free index unless you choose one.",
  import_modules:
    "Adds several modules to a plan at once and reports which were skipped and why.",
  remove_module_from_timetable: "Removes a module from a plan.",
  set_module_index:
    "Switches a module in your plan to a different class index.",
  set_module_lock:
    "Locks or unlocks a module's index so the generator keeps it or may change it.",
  switch_plan: "Switches which of your five plans is active.",
  clear_plan: "Empties a plan, after asking you to confirm.",
  add_custom_block:
    "Adds a personal commitment such as gym or a CCA to your active plan, clash-checked with modules.",
  remove_custom_block: "Removes a custom block from your active plan.",
  get_generation_config:
    "Shows the saved preferences the timetable generator uses by default.",
  update_generation_config:
    "Changes the saved preferences for generating timetables.",
  generate_timetables:
    "Finds clash-free timetable options for your plan and can apply one you choose.",
  get_share_link:
    "Gives you a read-only share link and an import code for a plan.",
  load_shared_timetable:
    "Replaces a plan with a shared timetable, asking you first if the plan is not empty.",
  export_calendar_ics:
    "Returns your plan as an iCalendar (.ics) file for Google Calendar, Apple Calendar or Outlook.",
  list_favourites: "Lists the modules you have starred.",
  set_favourite: "Stars or unstars a module.",
  calculate_cgpa_targets:
    "Shows the average grade you need in each honours class and the lowest letter grade that gets you there.",
  project_cgpa:
    "Projects your final CGPA and honours class if your remaining AU all earn a given grade.",
  optimise_fgo:
    "Suggests the Flexible Grading Option picks that raise your CGPA the most, using the same maths as the FGO planner.",
  get_current_module:
    "Shows the full record for the module you are viewing on a module page."
}

const missingSummaries = WEBMCP_TOOLS.filter(
  (tool) => !HUMAN_TOOL_SUMMARIES[tool.name]?.trim()
)
if (missingSummaries.length > 0) {
  throw new Error(
    `Add a human-written summary in HUMAN_TOOL_SUMMARIES for: ${missingSummaries
      .map((tool) => tool.name)
      .join(", ")}`
  )
}

export const webmcpToolSummary = (name: string): string => {
  const summary = HUMAN_TOOL_SUMMARIES[name]
  if (!summary) {
    throw new Error(`No human-written summary for WebMCP tool: ${name}`)
  }
  return summary
}

const groupedNames = new Set(GROUPS.flatMap(([, names]) => names))
const ungroupedTools = WEBMCP_TOOLS.filter(
  (tool) => !groupedNames.has(tool.name)
)
if (ungroupedTools.length > 0) {
  throw new Error(
    `Add these WebMCP tools to a docs group: ${ungroupedTools
      .map((tool) => tool.name)
      .join(", ")}`
  )
}

export const webmcpToolCount = WEBMCP_TOOLS.length

export const webmcpSlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z]+/g, "-")

export const webmcpGroups = GROUPS.map(([name, names]) => ({
  name,
  tools: names.map((toolName) => {
    const tool = WEBMCP_TOOLS.find((t) => t.name === toolName)
    if (!tool) {
      throw new Error(`WebMCP docs list an unknown tool: ${toolName}`)
    }
    return {
      name: tool.name,
      description: webmcpToolSummary(tool.name),
      readOnly: tool.readOnly,
      asksFirst: "consequential" in tool && tool.consequential === true
    }
  })
}))

export const webmcpGroupsFor = (names: readonly string[]) =>
  webmcpGroups.filter((group) => names.includes(group.name))

// The split of tools across the two reference pages. Kept beside the groups
// so the summary page and the detail pages cannot drift apart.
export const WEBMCP_PAGES: {
  name: string
  href: string
  groups: readonly string[]
}[] = [
  {
    name: "Read data",
    href: "/developers/webmcp/tools/data",
    groups: ["Module, index and exam data"]
  },
  {
    name: "Timetable, plans and grades",
    href: "/developers/webmcp/tools/plans",
    groups: [
      "Your timetable",
      "Generation",
      "Share, export and favourites",
      "Grades",
      "Page-specific"
    ]
  }
]

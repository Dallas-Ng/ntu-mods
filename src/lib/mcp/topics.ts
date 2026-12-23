import type { McpToolName } from "@/lib/mcp/tools"

// What the server covers, one phrase per tool, for every sentence that lists it.
// Keyed by tool, so a new tool fails tsc until it is described here; null means
// another tool's phrase already covers it.
const TOPIC_BY_TOOL = {
  list_semesters: null,
  search_modules: "module records",
  get_module: null,
  get_module_indexes: "class indexes",
  get_vacancies: "index vacancies",
  get_exam: "exam timetables",
  list_exams: null,
  get_programme_au: "programme AU requirements",
  check_degree_progress: "degree progress",
  plan_timetable: "timetable planning",
  get_academic_calendar: "the academic calendar",
  calculate_cgpa_targets: "CGPA planning",
  project_cgpa: null,
  get_fgo_rules: "FGO (S/U) choices",
  optimise_fgo: null
} as const satisfies Record<McpToolName, string | null>

/** "module records, class indexes, ... and programme AU requirements" */
export const MCP_TOPICS = new Intl.ListFormat("en-GB").format(
  Object.values(TOPIC_BY_TOOL).flatMap((topic) => topic ?? [])
)

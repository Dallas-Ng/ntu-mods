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
  get_programme_au: "programme AU requirements"
} as const satisfies Record<McpToolName, string | null>

/** "module records, class indexes, ... and programme AU requirements" */
export const MCP_TOPICS = new Intl.ListFormat("en-GB").format(
  Object.values(TOPIC_BY_TOOL).flatMap((topic) => topic ?? [])
)

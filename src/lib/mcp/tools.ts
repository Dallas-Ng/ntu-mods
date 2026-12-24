// The tools /mcp serves and /developers/mcp documents. They are WebMCP tools picked
// by name, so descriptions and input schemas have one source
// (webmcp/definitions.ts) and the three surfaces cannot drift. Everything left
// out reads or changes the user's browser state, which the server never has. The
// grade tools take numbers only, never a transcript, name or module code.

import { WEBMCP_TOOLS, type WebMcpToolName } from "@/lib/webmcp/definitions"

export const MCP_TOOL_NAMES = [
  "list_semesters",
  "search_modules",
  "get_module",
  "get_module_indexes",
  "get_vacancies",
  "get_exam",
  "list_exams",
  "get_programme_au",
  "check_degree_progress",
  "plan_timetable",
  "get_academic_calendar",
  "calculate_cgpa_targets",
  "project_cgpa",
  "get_fgo_rules",
  "optimise_fgo"
] as const satisfies readonly WebMcpToolName[]

export type McpToolName = (typeof MCP_TOOL_NAMES)[number]

export const MCP_TOOLS = MCP_TOOL_NAMES.map((name) =>
  WEBMCP_TOOLS.find((tool) => tool.name === name)!
)

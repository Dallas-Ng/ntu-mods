// Input checks and normalisation for the /mcp tools. The MCP SDK validates
// against definitions.ts first; these also guard direct callers and normalise
// accepted values (such as trimming codes and mapping BDE -> GLOAD).

import SEMESTERS from "@/data/api/semesters.json"

import {
  MAX_PROGRAMME_ID_LENGTH,
  MAX_QUERY_LENGTH,
  MCP_PROGRAMME_AU_DEFAULT_LIMIT,
  MCP_PROGRAMME_AU_MAX_LIMIT,
  MODULE_CODE
} from "@/lib/mcp/limits"
import { MODULE_TOPICS, getTopic } from "@/lib/module-topics"
import {
  PROGRAMME_CATEGORIES,
  type ProgrammeCategory
} from "@/lib/programme-au-categories"
import { latestSemester, latestYear } from "@/lib/semesters"
import { ToolError } from "@/lib/webmcp/core"

export { MAX_QUERY_LENGTH, MODULE_CODE }

export type Args = Record<string, unknown>

const LEVEL = /^[1-7]$/ // e.g. "1" through "7"
const SCHOOL = /^[A-Z0-9]{2,8}$/ // e.g. "CSC"
const CATEGORIES = ["CORE", "GLOAD", "MLOAD", "GERP", "CNY", "USP"]
const KNOWN_SEMESTERS = new Set(SEMESTERS.map((s) => s.code))

const MAX_ECHO = 64
const preview = (raw: unknown, max = MAX_ECHO) => {
  const text = String(raw)
  return text.length > max ? `${text.slice(0, max)}…` : text
}

export function moduleCode(args: Args): string {
  const value = String(args.code ?? "")
    .trim()
    .toUpperCase()
  if (!MODULE_CODE.test(value)) {
    throw new ToolError(`"${preview(args.code)}" is not a valid module code.`)
  }
  return value
}

/** A semester that has data. Both year and semester, or neither for the latest. */
export function semesterOf(args: Args) {
  const hasYear = args.year !== undefined
  const hasSemester = args.semester !== undefined
  if (hasYear !== hasSemester) {
    throw new ToolError(
      "Pass both year and semester, or neither for the latest."
    )
  }
  const year = String(args.year ?? latestYear).trim()
  const semester = String(args.semester ?? latestSemester)
    .trim()
    .toUpperCase()
  if (!KNOWN_SEMESTERS.has(`${year};${semester}`)) {
    throw new ToolError(
      `No data for ${preview(`${year};${semester}`)}. Use list_semesters for the semesters that have data.`
    )
  }
  return {
    year,
    semester,
    isLatest: year === latestYear && semester === latestSemester
  }
}

export function queryOf(value: unknown): string {
  const query = String(value ?? "").trim()
  if (query.length > MAX_QUERY_LENGTH) {
    throw new ToolError(`query must be at most ${MAX_QUERY_LENGTH} characters.`)
  }
  return query
}

export function limitOf(value: unknown, fallback: number, max: number) {
  const n = Math.floor(Number(value))
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback
}

/** A boolean search flag, or undefined when the caller left it out. */
export function flagOf(value: unknown, name: string): boolean | undefined {
  if (value === undefined) return undefined
  if (typeof value !== "boolean") {
    throw new ToolError(`${name} must be true or false.`)
  }
  return value
}

/** A MODULE_TOPICS slug, or undefined when the caller left it out. */
export function topicOf(value: unknown): string | undefined {
  if (value === undefined) return undefined
  const slug = String(value).trim().toLowerCase()
  if (!getTopic(slug)) {
    throw new ToolError(
      `topic must be one of ${MODULE_TOPICS.map((t) => t.slug).join(", ")}.`
    )
  }
  return slug
}

const MAX_COHORT_LENGTH = 20

/** Inputs of get_programme_au, and the query parameters of /api/programme-au. */
export const PROGRAMME_AU_PARAMS = [
  "query",
  "id",
  "category",
  "cohort",
  "noPhysics",
  "includeYears",
  "limit"
] as const

/**
 * Input check shared by get_programme_au and GET /api/programme-au, which only
 * differ in how many programmes they return.
 */
export function programmeAuArgs(
  args: Args,
  limits = {
    default: MCP_PROGRAMME_AU_DEFAULT_LIMIT,
    max: MCP_PROGRAMME_AU_MAX_LIMIT
  }
) {
  let id: string | undefined
  if (args.id !== undefined) {
    id = String(args.id).trim()
    if (!id || id.length > MAX_PROGRAMME_ID_LENGTH) {
      throw new ToolError(
        `id must be 1 to ${MAX_PROGRAMME_ID_LENGTH} characters.`
      )
    }
  }

  let cohort: string | undefined
  if (args.cohort !== undefined) {
    cohort = String(args.cohort).trim()
    if (!cohort || cohort.length > MAX_COHORT_LENGTH) {
      throw new ToolError(
        `cohort must be 1 to ${MAX_COHORT_LENGTH} characters, such as 2026-2027.`
      )
    }
  }

  const category = String(args.category ?? "all")
    .trim()
    .toLowerCase()
  if (
    category !== "all" &&
    !(PROGRAMME_CATEGORIES as readonly string[]).includes(category)
  ) {
    throw new ToolError(
      `category must be one of ${PROGRAMME_CATEGORIES.join(", ")} or all.`
    )
  }

  return {
    query: queryOf(args.query),
    id,
    category: category as ProgrammeCategory | "all",
    cohort,
    noPhysics: flagOf(args.noPhysics, "noPhysics") ?? false,
    includeYears: flagOf(args.includeYears, "includeYears"),
    limit: limitOf(args.limit, limits.default, limits.max)
  }
}

/** Filters for search_modules. "all" means no filter. */
export function searchFilters(args: Args) {
  let category = String(args.category ?? "all")
    .trim()
    .toUpperCase()
  if (category === "ALL") category = "all"
  if (category === "BDE") category = "GLOAD"
  if (category !== "all" && !CATEGORIES.includes(category)) {
    throw new ToolError(`category must be one of ${CATEGORIES.join(", ")}.`)
  }
  let level = String(args.level ?? "all").trim()
  if (level.toUpperCase() === "ALL") level = "all"
  if (level !== "all" && !LEVEL.test(level)) {
    throw new ToolError("level must be a digit from 1 to 7.")
  }
  const code = String(args.school ?? "")
    .trim()
    .toUpperCase()
  if (code && !SCHOOL.test(code)) {
    throw new ToolError("school must be a school code such as CSC or EEE.")
  }
  const school = code && code !== "ALL" ? code : "all"
  let au: number | undefined
  if (args.au !== undefined) {
    au = Number(args.au)
    if (!Number.isFinite(au)) throw new ToolError("au must be a number.")
  }
  return {
    category,
    level,
    school,
    au,
    noExam: flagOf(args.noExam, "noExam"),
    noPrerequisites: flagOf(args.noPrerequisites, "noPrerequisites"),
    passFail: flagOf(args.passFail, "passFail"),
    topic: topicOf(args.topic)
  }
}

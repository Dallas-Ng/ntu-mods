// The public API of ntumods.com as one OpenAPI 3.1 document. /developers/api renders
// from this and /developers/openapi.json serves it, so the docs cannot drift.
// Only public, read-only routes belong here. Keep infrastructure details and
// exact limits out: the abuse notes stay deliberately vague.

import { siteConfig } from "@/config/site"
import {
  MAX_PROGRAMME_ID_LENGTH,
  MAX_QUERY_LENGTH,
  PROGRAMME_AU_API_DEFAULT_LIMIT,
  PROGRAMME_AU_API_MAX_LIMIT,
  MODULE_CODE
} from "@/lib/mcp/limits"
import { PROGRAMME_CATEGORIES } from "@/lib/programme-au-categories"
import { VACANCY_INFO } from "@/lib/vacancy/format"

export interface OpenApiInput {
  /** Latest semester with class data, e.g. "2026_2". */
  indexSemester: string
  /** Latest semester with exam data, if any. */
  examSemester: string | null
}

const SEMESTER = {
  type: "string",
  pattern: "^[0-9]{4}_(1|2|S|T)$",
  description:
    "Academic year and semester as `year_semester`, where the semester is `1`, `2`, `S` or `T` (special terms)."
}

const SLOW_DOWN = {
  description:
    "Too many requests. Wait the number of seconds in the `Retry-After` header, then try again.",
  headers: {
    "Retry-After": {
      description: "Seconds to wait before retrying.",
      schema: { type: "integer" }
    }
  },
  content: {
    "application/json": { schema: { $ref: "#/components/schemas/Error" } }
  }
}

// Bump when an endpoint's behavior or response shape changes.
const UPDATED = "2026-12-22"

const PROGRAMME_AU_TOTALS = {
  core: { type: "number", description: "Core AU." },
  majorPe: { type: "number", description: "Major prescribed elective AU." },
  icc: {
    type: "number",
    description:
      "ICC AU: common core, professional and care, serve and learn combined."
  },
  bde: { type: "number", description: "BDE AU." },
  scholar: {
    type: "number",
    description: "Scholar programme AU (USP, TAISP and NGL) combined."
  },
  total: { type: "number", description: "Total AU for the programme." },
  overlap: {
    type: "number",
    description: "AU that can count towards two requirements at once."
  }
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })

const json = (schema: object, example?: unknown) => ({
  "application/json": { schema, ...(example ? { example } : {}) }
})

const ok = (description: string, content: object) => ({
  "200": { description, content }
})

// Shortened from the live response for SC1003.
const MODULE_EXAMPLE = {
  code: "SC1003",
  title: "Introduction To Computational Thinking & Programming",
  au: 3,
  description: "Computational thinking (CT) is the process of analysing ...",
  gradeType: null,
  school: "CSC",
  categories: ["CORE", "MLOAD", "GLOAD"],
  prerequisites: [],
  requires: [],
  requiredBy: ["SC1007", "SC1008", "SC2002"],
  mutuallyExclusiveWith: ["CE1003", "CZ1003", "SC1303"],
  restrictions: {
    notAvailableToProgramme: "AERO, ASEC, BASA, ...",
    notAvailableToAllProgrammeWith: "(Admyr 2011-2020)",
    notAvailableAsCore: null,
    notAvailableAsPe: null,
    notAvailableAsBdeUe: null
  },
  latestOffering: {
    year: "2025",
    semester: "2",
    isCurrentSemester: false,
    indexCount: 4
  },
  otherSemesters: [
    { year: "2025", semester: "1" },
    { year: "2024", semester: "2" }
  ],
  exam: null,
  url: `${siteConfig.url}/mods/SC1003`
}

const nullable = (type: string, description: string) => ({
  type: [type, "null"],
  description
})

export function buildOpenApi({ indexSemester, examSemester }: OpenApiInput) {
  const sem = (s: string) => ({ ...SEMESTER, example: s })

  return {
    openapi: "3.1.0",
    info: {
      title: "NTUMods public API",
      version: "1.0.0",
      summary: "Public, read-only NTU module, class index and exam data.",
      description:
        "Free for personal, non-commercial use, with no API key. Underlying course, index, exam, calendar and programme AU data originates from public NTU sources and may be out of date or wrong, so check STARS before you rely on it. NTUMods grants no licence over NTU's underlying data; reuse is subject to NTU's rights and Terms of Use (https://www.ntu.edu.sg/legal/terms-of-use). Use is at your own risk. The operator may change, limit or remove any API or dataset at any time, without notice. Please cache responses and keep to a modest request rate; excessive use returns `429` with a `Retry-After` header.",
      termsOfService: `${siteConfig.url}/terms`,
      contact: {
        name: siteConfig.name,
        url: `${siteConfig.url}/feedback`,
        email: siteConfig.email
      }
    },
    servers: [{ url: siteConfig.url }],
    tags: [
      { name: "Modules", description: "One module as JSON." },
      { name: "Vacancies", description: "Index vacancies and waitlists." },
      {
        name: "Public data",
        description: "Whole-dataset JSON files and dataset endpoints."
      },
      { name: "Discovery", description: "Files for tools and AI assistants." }
    ],
    paths: {
      "/api/modules/{code}": {
        get: {
          tags: ["Modules"],
          operationId: "getModule",
          "x-last-updated": UPDATED,
          summary: "Get one module",
          description:
            "Returns the record behind the module page `/mods/{code}`. Use an uppercase code and no query string. A lowercase code or a query string gets a `308` redirect to the canonical URL.",
          parameters: [
            {
              name: "code",
              in: "path",
              required: true,
              description: "Module code: uppercase letters and digits.",
              schema: {
                type: "string",
                pattern: MODULE_CODE.source,
                example: "SC1003"
              }
            }
          ],
          responses: {
            "200": {
              description: "The module.",
              content: json(ref("Module"), MODULE_EXAMPLE)
            },
            "308": {
              description:
                "Lowercase code or a query string. Follow the `Location` header to the canonical URL.",
              headers: { Location: { schema: { type: "string" } } }
            },
            "400": {
              description:
                "The code is not 2 to 12 uppercase letters or digits.",
              content: json(ref("Error"), { error: "Invalid module code" })
            },
            "404": {
              description: "No module with that code.",
              content: json(ref("Error"), { error: "No module ZZ9999" })
            },
            "429": SLOW_DOWN,
            "503": {
              description:
                "Temporarily unavailable. Retry after the number of seconds in the `Retry-After` header.",
              headers: SLOW_DOWN.headers,
              content: json(ref("Error"), { error: "Temporarily unavailable" })
            }
          }
        }
      },
      "/api/vacancies": {
        get: {
          tags: ["Vacancies"],
          operationId: "getVacancies",
          "x-last-updated": UPDATED,
          summary: "Vacancies and waitlists",
          description: `Vacancies and waitlist length for every class index, by module code. Only the semester the sweep last read is included. ${VACANCY_INFO}`,
          responses: {
            ...ok("Vacancies by module code.", {
              "application/json": {
                schema: ref("VacancyFeed"),
                "x-example-text": `{
  "semester": "2026_2",
  "mode": "registration",
  "intervalMinutes": 10,
  "courses": {
    "SC1003": {
      "at": 1790000000000,
      "indexes": { "10001": [22, 0] }
    },
    ...
  }
}`
              }
            }),
            "503": {
              description:
                "Temporarily unavailable. Retry after the number of seconds in the `Retry-After` header.",
              headers: SLOW_DOWN.headers,
              content: json(ref("Error"), { error: "Temporarily unavailable" })
            }
          }
        }
      },
      "/api/programme-au": {
        get: {
          tags: ["Public data"],
          operationId: "getProgrammeAu",
          "x-last-updated": UPDATED,
          summary: "Programme AU requirements",
          description:
            "Academic unit (AU) requirements by cohort for 600+ NTU degree programmes, from NTU's published Programme AU Requirements PDF. Filter by text query or category, or pass id for one programme with its year-by-year totals. Pass noPhysics=1 for totals that include PH1012 Physics A. Programmes marked TBC have no published numbers yet. An unknown parameter returns 400, and an empty one counts as left out.",
          parameters: [
            {
              name: "cohort",
              in: "query",
              description:
                "Cohort such as `2026-2027`. Defaults to the latest. An unknown cohort returns `404` and lists the available ones.",
              schema: {
                type: "string",
                pattern: "^[0-9]{4}-[0-9]{4}$",
                example: "2026-2027"
              }
            },
            {
              name: "query",
              in: "query",
              description:
                "Text to find in the programme id, name, group or category.",
              schema: {
                type: "string",
                maxLength: MAX_QUERY_LENGTH,
                example: "accountancy"
              }
            },
            {
              name: "category",
              in: "query",
              description:
                "Only programmes in this category, or `all` (default).",
              schema: {
                type: "string",
                enum: ["all", ...PROGRAMME_CATEGORIES]
              }
            },
            {
              name: "id",
              in: "query",
              description:
                "Exact programme id. Returns a list of that one programme, or `404` when it does not exist.",
              schema: {
                type: "string",
                maxLength: MAX_PROGRAMME_ID_LENGTH,
                example: "single-major/accountancy-group-a"
              }
            },
            {
              name: "noPhysics",
              in: "query",
              description:
                "Pass `1` or `true` to use the AU totals for students without A Level Physics who need to read PH1012 Physics A. Pass `0` or `false` (or omit) for standard totals.",
              schema: { type: "string", enum: ["1", "true", "0", "false"] }
            },
            {
              name: "includeYears",
              in: "query",
              description:
                "Pass `1` or `true` to include year-by-year AU totals, or `0` or `false` to leave them out. By default they are included when `id` is given or at most 10 programmes match.",
              schema: { type: "string", enum: ["1", "true", "0", "false"] }
            },
            {
              name: "limit",
              in: "query",
              description: `Most programmes to return. Default ${PROGRAMME_AU_API_DEFAULT_LIMIT}, at most ${PROGRAMME_AU_API_MAX_LIMIT}: a higher number is lowered to that, and anything that is not a positive number uses the default. \`total\` still counts every match.`,
              schema: {
                type: "integer",
                minimum: 1,
                maximum: PROGRAMME_AU_API_MAX_LIMIT,
                default: PROGRAMME_AU_API_DEFAULT_LIMIT
              }
            }
          ],
          responses: {
            "200": {
              description:
                "Matching programmes. The shape is the same with `id`, which gives a list of one.",
              content: {
                "application/json": {
                  schema: ref("ProgrammeAuResponse"),
                  "x-example-text": `{
  "cohort": "2026-2027",
  "academicYear": "AY2026-27",
  "label": "AY2026-27",
  "availableCohorts": [
    {
      "cohort": "2026-2027",
      "academicYear": "AY2026-27",
      "label": "AY2026-27",
      "updatedOn": "2026-07-22",
      "sourceUrl": "https://www.ntu.edu.sg/...",
      "programmeCount": 637,
      "tbcCount": 31
    }
  ],
  "updatedOn": "2026-07-22",
  "sourceUrl": "https://www.ntu.edu.sg/...",
  "footnotes": ["..."],
  "noPhysics": false,
  "total": 1,
  "shown": 1,
  "programmes": [
    {
      "id": "single-major/accountancy-group-a",
      "name": "Accountancy (Group A)",
      "category": "single-major",
      "categoryLabel": "Single Degree (Single Major) Programmes",
      "durationYears": 3,
      "flags": {},
      "page": 1,
      "totals": {
        "core": 70,
        "majorPe": 0,
        "icc": 32,
        "bde": 9,
        "scholar": 0,
        "total": 111,
        "overlap": 0
      },
      "years": [
        { "year": 1, "core": 28, "majorPe": 0, "icc": 14, "bde": 0, "scholar": 0, "total": 42, "overlap": 0 },
        ...
      ]
    }
  ]
}`
                }
              }
            },
            "400": {
              description:
                "A query parameter is unknown or invalid. The error names it.",
              content: json(ref("Error"), {
                error: "noPhysics must be 1, true, 0 or false."
              })
            },
            "404": {
              description:
                "No programme with that `id` in the cohort, or the requested `cohort` does not exist.",
              content: json(ref("Error"), {
                error:
                  "No programme not/a-real-programme exists in cohort 2026-2027. Use a query to find related programmes."
              })
            },
            "429": SLOW_DOWN
          }
        }
      },
      "/data/api/modules.json": {
        get: {
          tags: ["Public data"],
          operationId: "getModuleList",
          "x-last-updated": UPDATED,
          summary: "All modules",
          description:
            "Every module since AY2014, with its most recent offering. This is a large file: download it once and cache it instead of fetching it repeatedly.",
          responses: ok("The module list.", {
            "application/json": {
              schema: ref("ModuleList"),
              "x-example-text": `{
  "modules": [
    {
      "code": "AAA08A",
      "title": "Art As Commodity",
      "au": "3.0",
      "faculty": "NIE",
      "categories": ["CORE", "GLOAD"],
      "latestYear": "2019",
      "latestSemester": "2",
      "isCurrentSemester": false
    },
    ...
  ]
}`
            }
          })
        }
      },
      "/data/api/indexes/{semester}.json": {
        get: {
          tags: ["Public data"],
          operationId: "getIndexes",
          "x-last-updated": UPDATED,
          summary: "Class indexes for a semester",
          description: `Every class index in one semester, keyed by module code and then by index number. The latest semester is \`${indexSemester}\`.`,
          parameters: [
            {
              name: "semester",
              in: "path",
              required: true,
              schema: sem(indexSemester)
            }
          ],
          responses: {
            ...ok("Indexes by module code.", {
              "application/json": {
                schema: ref("IndexMap"),
                "x-example-text": `{
  "SC1003": {
    "10001": [
      {
        "key": "10001",
        "type": "LEC",
        "group": "LE",
        "day": 1,
        "time": "0930-1020",
        "venue": "LT1",
        "remarks": "",
        "duration": 2
      },
      ...
    ],
    ...
  },
  ...
}`
              }
            }),
            "404": { description: "No data for that semester." }
          }
        }
      },
      "/data/api/exams/{semester}.json": {
        get: {
          tags: ["Public data"],
          operationId: "getExams",
          "x-last-updated": UPDATED,
          summary: "Exam timetable for a semester",
          description: `Exam date, start and end time, and duration, by module code. Venues are not in this data.${
            examSemester ? ` The latest semester is \`${examSemester}\`.` : ""
          }`,
          parameters: [
            {
              name: "semester",
              in: "path",
              required: true,
              schema: sem(examSemester ?? indexSemester)
            }
          ],
          responses: {
            ...ok("Exams by module code.", {
              "application/json": {
                schema: ref("ExamMap"),
                "x-example-text": `{
  "AB0403": {
    "key": "AB0403",
    "name": "DECISION MAKING WITH PROGRAMMING & ANALYTICS",
    "date": "27 April 2027",
    "day": 2,
    "start_time": "5.00 pm",
    "end_time": "6.30 pm",
    "duration": 3
  },
  ...
}`
              }
            }),
            "404": { description: "No data for that semester." }
          }
        }
      },
      "/data/api/calendar.json": {
        get: {
          tags: ["Public data"],
          operationId: "getCalendar",
          "x-last-updated": UPDATED,
          summary: "Academic calendar",
          description:
            "NTU academic calendar by academic year: teaching weeks, recess, revision and exam periods, public holidays and no-class days. Dates are ISO YYYY-MM-DD.",
          responses: ok("Academic calendar keyed by academic year.", {
            "application/json": {
              schema: { type: "object" },
              "x-example-text": `{
  "2026": {
    "academicYear": 2026,
    "indicative": false,
    "semesters": {
      "2026;1": {
        "teachingWeeks": { "1": "2026-08-10", ... },
        "recess": { "start": "2026-09-28", "end": "2026-10-02" },
        "revisionAndExams": { "start": "2026-11-16", "end": "2026-12-04" }
      }
    }
  }
}`
            }
          })
        }
      },
      "/data/api/programme-au/cohorts.json": {
        get: {
          tags: ["Public data"],
          operationId: "getProgrammeAuCohorts",
          "x-last-updated": UPDATED,
          summary: "Programme AU cohorts",
          description:
            "Metadata for every published Programme AU Requirements cohort, newest first.",
          responses: ok("List of published cohorts.", {
            "application/json": {
              schema: {
                type: "array",
                items: ref("ProgrammeAuCohort")
              }
            }
          })
        }
      },
      "/data/api/programme-au/{cohort}.json": {
        get: {
          tags: ["Public data"],
          operationId: "getProgrammeAuFile",
          "x-last-updated": UPDATED,
          summary: "Programme AU requirements dataset",
          description:
            "Full Programme AU Requirements dataset for one intake cohort, including footnotes and raw AU cells (`au`, optional `noPhysicsAu` and `overlapAu`).",
          parameters: [
            {
              name: "cohort",
              in: "path",
              required: true,
              description: "Cohort id such as `2026-2027`.",
              schema: {
                type: "string",
                pattern: "^[0-9]{4}-[0-9]{4}$",
                example: "2026-2027"
              }
            }
          ],
          responses: {
            ...ok("Full cohort dataset.", {
              "application/json": {
                schema: { type: "object" }
              }
            }),
            "404": { description: "No data for that cohort." }
          }
        }
      },
      "/.well-known/ai-catalog.json": {
        get: {
          tags: ["Discovery"],
          operationId: "getAiCatalog",
          "x-last-updated": UPDATED,
          summary: "AI catalog",
          description:
            "A machine-readable list of what an AI agent can use on this site, in the ai-catalog format. It always points to the latest semester files.",
          responses: ok("The catalog.", {
            "application/json": {
              schema: { type: "object" },
              "x-example-text": `{
  "specVersion": "1.0",
  "host": {
    "displayName": "NTUMods",
    "identifier": "${siteConfig.url}",
    ...
  },
  "entries": [
    {
      "displayName": "Module record API",
      "type": "application/json",
      "url": "${siteConfig.url}/api/modules/SC1003",
      ...
    },
    ...
  ]
}`
            }
          })
        }
      },
      "/.well-known/webmcp.json": {
        get: {
          tags: ["Discovery"],
          operationId: "getWebMcpTools",
          "x-last-updated": UPDATED,
          summary: "WebMCP tool list (early developer preview)",
          description:
            "The names and input schemas of the tools the site registers through WebMCP. The tools only run inside a supporting browser tab on ntumods.com, on the visitor's own saved plans. This file is for discovery.",
          responses: ok("The tool list.", {
            "application/json": {
              schema: { type: "object" },
              "x-example-text": `{
  "name": "NTUMods",
  "url": "${siteConfig.url}",
  "tools": [
    {
      "name": "search_modules",
      "title": "Search modules",
      "description": "Search NTU modules by code or title. ...",
      "inputSchema": { ... },
      ...
    },
    ...
  ]
}`
            }
          })
        }
      },
      "/llms.txt": {
        get: {
          tags: ["Discovery"],
          operationId: "getLlmsTxt",
          "x-last-updated": UPDATED,
          summary: "Site summary for language models",
          responses: ok("Plain text.", {
            "text/plain": {
              schema: { type: "string" },
              "x-example-text": `# NTUMods

> NTUMods is a free, independent timetable planner, module browser, and exam schedule for Nanyang Technological University (NTU) students in Singapore. ...

## Core Tools

- [Timetable Planner](${siteConfig.url}/timetable): Visual timetable builder with automatic clash detection ...
- [Module Browser](${siteConfig.url}/mods): Search NTU modules by code or title ...
...`
            }
          })
        }
      },
      "/llms.md": {
        get: {
          tags: ["Discovery"],
          operationId: "getLlmsMd",
          "x-last-updated": UPDATED,
          summary: "Site summary for language models, as Markdown",
          description: "The same content as `/llms.txt`, served as Markdown.",
          responses: ok("Markdown.", {
            "text/markdown": {
              schema: { type: "string" },
              "x-example-text": `# NTUMods

> NTUMods is a free, independent timetable planner, module browser, and exam schedule ...

## Core Tools

- [Timetable Planner](${siteConfig.url}/timetable): ...
...`
            }
          })
        }
      }
    },
    components: {
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: { error: { type: "string" } }
        },
        Semester: {
          type: "object",
          properties: {
            year: { type: "string", example: "2025" },
            semester: { type: "string", enum: ["1", "2", "S", "T"] }
          }
        },
        Module: {
          type: "object",
          properties: {
            code: { type: "string", description: "Module code." },
            title: { type: "string", description: "Module title." },
            au: { type: "number", description: "Academic units." },
            description: nullable("string", "Course description."),
            gradeType: nullable("string", "Grading scheme, when stated."),
            school: nullable("string", "Owning school code."),
            categories: {
              type: "array",
              items: { type: "string" },
              description: "Labels such as `CORE`, `GLOAD` or `MLOAD`."
            },
            prerequisites: {
              type: "array",
              items: { type: "array", items: { type: "string" } },
              description:
                "Groups of module codes. Every group must be met, and any one module in a group meets it."
            },
            requires: {
              type: "array",
              items: { type: "string" },
              description: "All module codes this module depends on."
            },
            requiredBy: {
              type: "array",
              items: { type: "string" },
              description: "Modules that list this one as a prerequisite."
            },
            mutuallyExclusiveWith: {
              type: "array",
              items: { type: "string" },
              description:
                "Modules that cannot be taken together with this one."
            },
            restrictions: {
              type: "object",
              description:
                "Programme restrictions as NTU publishes them. Each field is a free-text list or null.",
              properties: {
                notAvailableToProgramme: nullable(
                  "string",
                  "Programmes that cannot take it."
                ),
                notAvailableToAllProgrammeWith: nullable(
                  "string",
                  "Cohort or programme rule."
                ),
                notAvailableAsCore: nullable("string", "Cannot count as core."),
                notAvailableAsPe: nullable(
                  "string",
                  "Cannot count as a prescribed elective."
                ),
                notAvailableAsBdeUe: nullable(
                  "string",
                  "Cannot count as BDE or UE."
                )
              }
            },
            latestOffering: {
              type: "object",
              description: "The most recent semester the module was offered.",
              properties: {
                year: {
                  type: "string",
                  description: "Academic year, such as `2025`."
                },
                semester: {
                  type: "string",
                  description: "`1`, `2`, `S` or `T` (special terms)."
                },
                isCurrentSemester: {
                  type: "boolean",
                  description: "True if that is the latest semester."
                },
                indexCount: {
                  type: "integer",
                  description: "Number of class indexes in that semester."
                }
              }
            },
            otherSemesters: {
              type: "array",
              items: ref("Semester"),
              description: "Earlier semesters the module was offered."
            },
            exam: {
              oneOf: [ref("Exam"), { type: "null" }],
              description: "Exam in the latest offering, if one is published."
            },
            url: {
              type: "string",
              format: "uri",
              description: "The module page."
            }
          }
        },
        ProgrammeAuCohort: {
          type: "object",
          properties: {
            cohort: {
              type: "string",
              description: "Cohort id such as `2026-2027`."
            },
            academicYear: {
              type: "string",
              description: "Academic year such as `AY2026-27`."
            },
            label: {
              type: "string",
              description: "Short label for the cohort."
            },
            updatedOn: {
              type: "string",
              description: "Date the source PDF was published, as YYYY-MM-DD."
            },
            sourceUrl: {
              type: "string",
              format: "uri",
              description: "NTU's published Programme AU Requirements PDF."
            },
            programmeCount: {
              type: "integer",
              description: "Number of programmes in the cohort."
            },
            tbcCount: {
              type: "integer",
              description:
                "Number of programmes whose AU totals are not yet confirmed."
            }
          }
        },
        ProgrammeAuProgramme: {
          type: "object",
          required: [
            "id",
            "name",
            "category",
            "categoryLabel",
            "durationYears",
            "flags",
            "page",
            "totals"
          ],
          properties: {
            id: {
              type: "string",
              description:
                "Programme id, such as `single-major/accountancy-group-a`."
            },
            name: { type: "string", description: "Programme name." },
            group: {
              type: "string",
              description: "Group or track, when the source lists one."
            },
            category: {
              type: "string",
              enum: PROGRAMME_CATEGORIES,
              description: "Programme category."
            },
            categoryLabel: {
              type: "string",
              description: "Category name as NTU publishes it."
            },
            subCategory: {
              type: "string",
              description: "Sub-category, when the source lists one."
            },
            durationYears: {
              type: "integer",
              description: "Normal duration in years."
            },
            flags: {
              type: "object",
              properties: {
                hasPhysicsOption: { type: "boolean" },
                hasOverlap: { type: "boolean" },
                hasPi: { type: "boolean" },
                hasPa: { type: "boolean" },
                isWSDeg: { type: "boolean" },
                isAccelerated: { type: "boolean" },
                isTbc: { type: "boolean" }
              }
            },
            page: {
              type: "integer",
              description: "Page of the source PDF this programme is on."
            },
            totals: {
              type: "object",
              description: "Computed AU totals for the programme.",
              properties: PROGRAMME_AU_TOTALS
            },
            years: {
              type: "array",
              description:
                "Computed AU totals by year of study. Included when `id` is given or at most 10 programmes match, unless `includeYears` says otherwise.",
              items: {
                type: "object",
                properties: {
                  year: {
                    type: "integer",
                    description: "Year of study, starting at 1."
                  },
                  ...PROGRAMME_AU_TOTALS
                }
              }
            }
          }
        },
        ProgrammeAuResponse: {
          type: "object",
          required: [
            "cohort",
            "academicYear",
            "label",
            "availableCohorts",
            "updatedOn",
            "sourceUrl",
            "footnotes",
            "noPhysics",
            "total",
            "shown",
            "programmes"
          ],
          properties: {
            cohort: { type: "string", description: "Cohort returned." },
            academicYear: {
              type: "string",
              description: "Academic year of the cohort."
            },
            label: {
              type: "string",
              description: "Display name of the cohort."
            },
            availableCohorts: {
              type: "array",
              items: ref("ProgrammeAuCohort"),
              description: "Every published cohort, newest first."
            },
            updatedOn: {
              type: "string",
              description: "Date the source PDF was published, as YYYY-MM-DD."
            },
            sourceUrl: {
              type: "string",
              format: "uri",
              description: "NTU's published Programme AU Requirements PDF."
            },
            footnotes: {
              type: "array",
              items: { type: "string" },
              description: "Footnotes from the PDF."
            },
            noPhysics: {
              type: "boolean",
              description: "Whether the totals are the no-physics ones."
            },
            total: {
              type: "integer",
              description: "Number of programmes matching the filters."
            },
            shown: {
              type: "integer",
              description: "Number of programmes returned, up to `limit`."
            },
            programmes: {
              type: "array",
              items: ref("ProgrammeAuProgramme")
            }
          }
        },
        ModuleList: {
          type: "object",
          properties: {
            modules: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  code: { type: "string", description: "Module code." },
                  title: { type: "string", description: "Module title." },
                  au: {
                    type: "string",
                    description: "Academic units, as text such as `3.0`."
                  },
                  faculty: {
                    type: "string",
                    description: "School code, or empty."
                  },
                  categories: {
                    type: "array",
                    items: { type: "string" },
                    description: "Labels such as `CORE`, `GLOAD` or `MLOAD`."
                  },
                  latestYear: {
                    type: "string",
                    description: "Year of the most recent offering."
                  },
                  latestSemester: {
                    type: "string",
                    description: "Semester of the most recent offering."
                  },
                  isCurrentSemester: {
                    type: "boolean",
                    description: "True if it is offered in the latest semester."
                  },
                  notAvailableToProgramme: {
                    type: "string",
                    description:
                      "Programmes that cannot take it. Only present when set."
                  },
                  notOfferedAsBde: {
                    type: "boolean",
                    description:
                      "True when NTU marks the module as not offered as a BDE. Only present when true."
                  },
                  noPrerequisites: {
                    type: "boolean",
                    description:
                      "True when NTU lists no prerequisite. Only present when true."
                  },
                  gradeType: {
                    type: "string",
                    description:
                      "Grading scheme, such as `Pass/Fail`. Only present when set."
                  },
                  hasExam: {
                    type: "boolean",
                    description:
                      "True when the module appears in the published exam timetable for its latest offering. Only present when true."
                  },
                  noExam: {
                    type: "boolean",
                    description:
                      "True when the exam timetable for its latest offering is published and does not list this module. Only present when true."
                  }
                }
              }
            }
          }
        },
        IndexMap: {
          type: "object",
          description:
            "Module code to index number to the list of class slots.",
          additionalProperties: {
            type: "object",
            additionalProperties: { type: "array", items: ref("ClassSlot") }
          },
          example: {
            SC1003: {
              "10001": [
                {
                  key: "10001",
                  type: "LEC",
                  group: "LE",
                  day: 1,
                  time: "0930-1020",
                  venue: "LT1",
                  remarks: "",
                  duration: 2
                }
              ]
            }
          }
        },
        ClassSlot: {
          type: "object",
          properties: {
            key: { type: "string", description: "Index number." },
            type: {
              type: "string",
              description: "`LEC`, `TUT`, `LAB`, `SEM` and so on."
            },
            group: { type: "string" },
            day: {
              type: "integer",
              description: "Day of the week, `1` Monday to `6` Saturday."
            },
            time: {
              type: "string",
              description: "`HHMM-HHMM`, 24 hour clock."
            },
            venue: { type: "string" },
            remarks: { type: "string", description: "Week pattern and notes." },
            duration: { type: "integer", description: "Length in half hours." }
          }
        },
        Exam: {
          type: "object",
          properties: {
            key: { type: "string", description: "Module code." },
            name: { type: "string", description: "Module title." },
            date: {
              type: "string",
              description: "Exam date as text.",
              example: "27 April 2027"
            },
            day: {
              type: "integer",
              description: "Day of the week, `1` Monday to `7` Sunday."
            },
            start_time: {
              type: "string",
              description: "Start time as text.",
              example: "9.00 am"
            },
            end_time: {
              type: "string",
              description: "End time as text.",
              example: "11.30 am"
            },
            duration: { type: "integer", description: "Length in half hours." }
          }
        },
        ExamMap: {
          type: "object",
          description: "Module code to exam.",
          additionalProperties: ref("Exam")
        },
        VacancyFeed: {
          type: "object",
          properties: {
            semester: nullable(
              "string",
              "Semester the readings are for, as `year_semester`, or null before the first read."
            ),
            mode: {
              type: "string",
              enum: ["registration", "term", "off"],
              description: "How often the page is read right now."
            },
            intervalMinutes: {
              type: "integer",
              description:
                "Minutes between reads in the current mode, and 0 when paused."
            },
            courses: {
              type: "object",
              description: "Module code to its newest reading.",
              additionalProperties: {
                type: "object",
                properties: {
                  at: {
                    type: "integer",
                    description: "When NTU was asked, in epoch milliseconds."
                  },
                  indexes: {
                    type: "object",
                    description:
                      "Class index to `[vacancies, waitlist]`. A waitlist length of 0 means no queue.",
                    additionalProperties: {
                      type: "array",
                      items: { type: "integer" },
                      minItems: 2,
                      maxItems: 2
                    },
                    example: { "10204": [22, 0] }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}

export type OpenApiDocument = ReturnType<typeof buildOpenApi>

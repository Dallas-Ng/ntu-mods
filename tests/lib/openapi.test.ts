import { describe, expect, it } from "vitest"

import { buildOpenApi } from "@/lib/openapi"

const spec = buildOpenApi({ indexSemester: "2026_2", examSemester: "2026_2" })
const paths = Object.keys(spec.paths)

describe("openapi", () => {
  it("only lists public routes", () => {
    for (const p of paths) {
      expect(p).toMatch(
        /^\/(api\/(modules|vacancies|programme-au)|data\/api|\.well-known|llms\.)/
      )
    }
  })

  it("leaves out internal routes and infrastructure details", () => {
    const text = JSON.stringify(spec).toLowerCase()
    for (const word of [
      "/api/feedback",
      "article-views",
      "/ingest",
      "d1",
      "limiter",
      "binding",
      "per ip",
      "per-ip"
    ]) {
      expect(text).not.toContain(word)
    }
    expect(JSON.stringify(spec)).not.toMatch(/\b\d+ requests\b/)
  })

  it("documents every module API status", () => {
    const responses = spec.paths["/api/modules/{code}"].get.responses
    expect(Object.keys(responses).sort()).toEqual([
      "200",
      "308",
      "400",
      "404",
      "429",
      "503"
    ])
  })

  it("documents the vacancy feed by module code", () => {
    const vacancies = spec.paths["/api/vacancies"].get
    expect(vacancies.responses["200"].content).toHaveProperty(
      "application/json.schema.$ref",
      "#/components/schemas/VacancyFeed"
    )
    expect(spec.components.schemas.VacancyFeed).toMatchObject({
      properties: {
        semester: { type: ["string", "null"] },
        courses: { additionalProperties: { type: "object" } }
      }
    })
  })

  it("requires distinguishing fields on programme-au oneOf schemas", () => {
    const { ProgrammeAuResponse, ProgrammeAuProgramme } =
      spec.components.schemas
    expect(ProgrammeAuResponse.required).toEqual(
      expect.arrayContaining([
        "cohort",
        "availableCohorts",
        "updatedOn",
        "sourceUrl",
        "count",
        "programmes"
      ])
    )
    expect(ProgrammeAuProgramme.required).toEqual(
      expect.arrayContaining([
        "id",
        "name",
        "category",
        "categoryLabel",
        "durationYears",
        "flags",
        "page",
        "totals"
      ])
    )
    expect(ProgrammeAuProgramme.properties).toHaveProperty("cohort")
    expect(
      spec.paths["/api/programme-au"].get.responses["404"].description
    ).toContain("cohort")
  })
})

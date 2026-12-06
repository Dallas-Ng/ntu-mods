import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { parseVacancyPage } from "@/lib/vacancy/parse"

// Real replies from NTU's vacancy page, saved on 2026-12-04.
const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "latin1")

describe("parseVacancyPage", () => {
  it("reads one index and skips its continuation rows", () => {
    expect(parseVacancyPage(fixture("SC2002.html"))).toEqual({
      kind: "ok",
      semester: "2026_2",
      indexes: { "10204": [22, 0] }
    })
  })

  it("reads several indexes", () => {
    const page = parseVacancyPage(fixture("CC0001.html"))
    expect(page.kind).toBe("ok")
    if (page.kind !== "ok") return
    expect(Object.keys(page.indexes)).toEqual(["37551", "37552", "37553"])
    expect(page.indexes["37551"]).toEqual([0, 0])
  })

  it("recognises a course NTU does not offer", () => {
    expect(parseVacancyPage(fixture("not-offered.html"))).toEqual({
      kind: "not-offered"
    })
  })

  it("recognises NTU's overnight closed notice", () => {
    expect(parseVacancyPage(fixture("closed.html"))).toEqual({
      kind: "closed"
    })
  })

  it("treats anything else as unknown", () => {
    expect(parseVacancyPage("<html>Service unavailable</html>")).toEqual({
      kind: "unknown"
    })
  })
})

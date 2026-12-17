import { describe, expect, it } from "vitest"

import { isKnownModulePath } from "@/lib/known-module-paths"
import {
  latestOfferings,
  versionedOfferings
} from "@/lib/server/db/json-source"

describe("isKnownModulePath", () => {
  it("accepts every non-module href", () => {
    for (const href of [
      "/",
      "/mods",
      "/mods/AB1234/2025/1/extra",
      "/articles/ntu-course-catalogue",
      "#section",
      "mailto:hello@example.com",
      "https://example.com/mods/ZZ9999"
    ]) {
      expect(isKnownModulePath(href), href).toBe(true)
    }
  })

  it("accepts module paths from latest and versioned offerings", () => {
    const latest = latestOfferings()[0]
    expect(isKnownModulePath(`/mods/${latest.code}`)).toBe(true)
    expect(
      isKnownModulePath(
        `/mods/${latest.code}/${latest.year}/${latest.semester}`
      )
    ).toBe(true)

    const versioned = versionedOfferings(0)[0]
    expect(
      isKnownModulePath(
        `/mods/${versioned.code}/${versioned.year}/${versioned.semester}`
      )
    ).toBe(true)
  })

  it("rejects module paths missing from the data", () => {
    expect(isKnownModulePath("/mods/ZZ9999")).toBe(false)
    expect(isKnownModulePath("/mods/ZZ9999/2026/1")).toBe(false)
    expect(isKnownModulePath("/mods/ZZ9999/2026/2")).toBe(false)
  })

  it("handles trailing slash, .html, query and hash", () => {
    const code = latestOfferings()[0].code
    for (const href of [
      `/mods/${code}/`,
      `/mods/${code}.html`,
      `/mods/${code}?from=article`,
      `/mods/${code}#offerings`,
      `https://ntumods.com/mods/${code}/`
    ]) {
      expect(isKnownModulePath(href), href).toBe(true)
    }
    for (const href of [
      "/mods/ZZ9999/",
      "/mods/ZZ9999.html",
      "/mods/ZZ9999?from=article",
      "/mods/ZZ9999#offerings",
      "https://ntumods.com/mods/ZZ9999/"
    ]) {
      expect(isKnownModulePath(href), href).toBe(false)
    }
  })
})

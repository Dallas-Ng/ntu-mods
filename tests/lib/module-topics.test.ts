import { describe, expect, it } from "vitest"

import {
  MODULE_TOPICS,
  getTopic,
  matchesTopic,
  type ModuleTopic
} from "@/lib/module-topics"

describe("MODULE_TOPICS", () => {
  it("has unique slugs and a valid scope", () => {
    const slugs = MODULE_TOPICS.map((topic) => topic.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    for (const topic of MODULE_TOPICS) {
      expect(["bde", "all"]).toContain(topic.scope)
    }
  })

  it("finds topics by slug", () => {
    expect(getTopic("languages")?.scope).toBe("bde")
    expect(getTopic("film")?.scope).toBe("all")
    expect(getTopic("missing")).toBeUndefined()
  })

  it("gives every topic lower-case aliases used by only one topic", () => {
    const seen = new Map<string, string>()
    for (const topic of MODULE_TOPICS) {
      expect(topic.aliases.length).toBeGreaterThan(0)
      for (const alias of topic.aliases) {
        expect(alias).toBe(alias.toLowerCase())
        expect(alias).toBe(alias.trim())
        expect(alias.length).toBeGreaterThan(0)
        expect(seen.has(alias)).toBe(false)
        seen.set(alias, topic.slug)
      }
    }
  })
})

describe("language and sports topics", () => {
  it("matches language modules by code", () => {
    const topic = getTopic("languages")!
    expect(matchesTopic(topic, "LK5001", "Korean Language Level 1", "")).toBe(
      true
    )
    expect(matchesTopic(topic, "LA5001", "Arabic Language Level 1", "")).toBe(
      true
    )
    expect(matchesTopic(topic, "CZ2001", "Algorithms", "")).toBe(false)
  })

  it("matches sports modules by code", () => {
    const topic = getTopic("sports")!
    expect(matchesTopic(topic, "SS5101", "Badminton", "")).toBe(true)
    expect(matchesTopic(topic, "SS5607", "Sport Biomechanics", "")).toBe(true)
    expect(matchesTopic(topic, "SS6101", "Not a sports module", "")).toBe(false)
  })
})

describe("keyword topics", () => {
  it("matches AI in titles, descriptions and phrases", () => {
    const topic = getTopic("ai")!
    expect(
      matchesTopic(topic, "BC3409", "AI in Accounting & Finance", "")
    ).toBe(true)
    expect(
      matchesTopic(topic, "CT3202", "Machine Learning Fundamentals", "")
    ).toBe(true)
    expect(
      matchesTopic(
        topic,
        "SC4000",
        "Computational Methods",
        "Covers machine learning, deep learning and neural networks"
      )
    ).toBe(true)
    // One passing mention in a description is not an AI module.
    expect(
      matchesTopic(
        topic,
        "MA3006",
        "Fluid Mechanics",
        "Covers flow solvers, including AI-assisted ones"
      )
    ).toBe(false)
    expect(
      matchesTopic(
        topic,
        "BC2410",
        "Prescriptive Analytics with Generative AI",
        ""
      )
    ).toBe(true)
  })

  it("does not match 'ai' or 'generative' inside longer words", () => {
    const topic = getTopic("ai")!
    expect(
      matchesTopic(topic, "DP2001", "Painting with Oil & Acrylic", "")
    ).toBe(false)
    expect(
      matchesTopic(
        topic,
        "BS4018",
        "Biology of Aging & Neurodegeneration",
        "Pathologic mechanisms underlying neurodegenerative diseases"
      )
    ).toBe(false)
  })

  it("matches sustainability terms but not carbon materials", () => {
    const topic = getTopic("sustainability")!
    expect(matchesTopic(topic, "BF2228", "Sustainable Finance", "")).toBe(true)
    expect(matchesTopic(topic, "CY1007", "Climate Change", "")).toBe(true)
    expect(
      matchesTopic(
        topic,
        "HS4012",
        "Green Transformations",
        "The circular economy"
      )
    ).toBe(true)
    expect(
      matchesTopic(
        topic,
        "MS2084",
        "Phase Transformations & Kinetics in Steels",
        "Work in the lab on different carbon steel samples"
      )
    ).toBe(false)
  })

  it("matches film and cinema but not thin film or screening", () => {
    const topic = getTopic("film")!
    expect(matchesTopic(topic, "DF2001", "Film Editing", "")).toBe(true)
    expect(matchesTopic(topic, "CS4054", "Asian Cinema", "")).toBe(true)
    expect(
      matchesTopic(
        topic,
        "DF1100",
        "Sight & Sound",
        "Cinematic storytelling through sound and moving image"
      )
    ).toBe(true)
    expect(matchesTopic(topic, "MS3012", "Thin Film Deposition", "")).toBe(
      false
    )
    expect(
      matchesTopic(
        topic,
        "BS2030",
        "Modern Genomics",
        "Genome-wide CRISPR screens and sequencing"
      )
    ).toBe(false)
    expect(matchesTopic(topic, "AAA18L", "Silkscreen Printing", "")).toBe(false)
    expect(matchesTopic(topic, "LF5003", "French Language Level 3", "")).toBe(
      false
    )
  })

  it("ignores a single passing film mention in a description", () => {
    const topic = getTopic("film")!
    expect(
      matchesTopic(
        topic,
        "HL1005",
        "Introduction to Singapore Literature",
        "Poems, novels, memoirs, films, and plays"
      )
    ).toBe(false)
  })
})

describe("matchesTopic", () => {
  const topic: ModuleTopic = {
    slug: "test",
    name: "Test",
    scope: "all",
    description: "Test topic.",
    aliases: [],
    include: ["ZZ9999"],
    exclude: ["DF2001"],
    matches: () => false
  }

  it("lets the include list force a module in", () => {
    expect(matchesTopic(topic, "ZZ9999", "", "")).toBe(true)
  })

  it("lets the exclude list force a module out", () => {
    expect(matchesTopic(topic, "DF2001", "Film Editing", "")).toBe(false)
  })

  it("falls back to the rule", () => {
    expect(matchesTopic(topic, "CZ2001", "Algorithms", "")).toBe(false)
  })
})

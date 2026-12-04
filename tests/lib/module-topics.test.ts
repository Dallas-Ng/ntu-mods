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

describe("new topic rules", () => {
  interface Fixture {
    code: string
    title: string
    description: string
  }

  const FIXTURES: Record<string, { positive: Fixture; negative: Fixture }> = {
    finance: {
      positive: { code: "BF2201", title: "Investments", description: "" },
      negative: {
        code: "AB3601",
        title: "Strategic Management",
        description:
          "Financial performance and financial ratios shape firm strategy."
      }
    },
    marketing: {
      positive: {
        code: "BM2506",
        title: "Digital Marketing: Connecting with Customers in Today's World",
        description: ""
      },
      negative: {
        code: "CS2059",
        title: "Social Consequences of Mobile Communication",
        description: "Advertising and branding of mobile services."
      }
    },
    psychology: {
      positive: {
        code: "HP1000",
        title: "Introduction to Psychology",
        description: ""
      },
      negative: {
        code: "HE4040",
        title: "Behavioral Economics",
        description: "Psychology and mental health appear once."
      }
    },
    music: {
      positive: {
        code: "AAI08C",
        title: "Popular Music Arrangement with Technology",
        description: ""
      },
      negative: {
        code: "PH3201",
        title: "Statistical Mechanics I",
        description: "The ensemble average describes many-particle systems."
      }
    },
    history: {
      positive: {
        code: "HH1003",
        title: "Asia-Pacific in Global History: From 1800",
        description: ""
      },
      negative: {
        code: "MA3006",
        title: "Fluid Mechanics",
        description: "The history of the field and its historical methods."
      }
    },
    "art-and-design": {
      positive: {
        code: "AAA18H",
        title: "Painting with Oil & Acrylic",
        description: ""
      },
      negative: {
        code: "CV3012",
        title: "Steel Design",
        description: "Design of steel structures and design codes."
      }
    },
    photography: {
      positive: {
        code: "DP2005",
        title: "Photography: Colour & Context",
        description: ""
      },
      negative: {
        code: "CM5002",
        title: "Forensic Science",
        description: "Photographic evidence is one kind of evidence."
      }
    },
    "data-science": {
      positive: { code: "MH2510", title: "Statistics I", description: "" },
      negative: {
        code: "PH3201",
        title: "Statistical Mechanics I",
        description: "Statistical mechanics describes ensembles."
      }
    },
    cybersecurity: {
      positive: { code: "SC4063", title: "Network Security", description: "" },
      negative: {
        code: "BS2025",
        title: "One Health",
        description: "Food security and water security are part of the agenda."
      }
    },
    robotics: {
      positive: {
        code: "MA2603",
        title: "Mechanics & Modelling of Robot Manipulators",
        description: ""
      },
      negative: {
        code: "BS1009",
        title: "Introduction to Computational Thinking",
        description: "Robots are one application of the ideas."
      }
    },
    philosophy: {
      positive: { code: "HY2025", title: "Medical Ethics", description: "" },
      negative: {
        code: "BE1401",
        title: "Business Operations & Process",
        description: "Ethical supply chains and moral responsibility."
      }
    },
    entrepreneurship: {
      positive: {
        code: "ET5001",
        title: "Foundations of Innovation & Entrepreneurship",
        description: ""
      },
      negative: {
        code: "BF2100",
        title: "Ethics in the Investment Profession",
        description: "Venture capital is one career path."
      }
    }
  }

  for (const [slug, { positive, negative }] of Object.entries(FIXTURES)) {
    it(`matches ${slug} and rejects a false friend`, () => {
      const topic = getTopic(slug)
      expect(topic).toBeDefined()
      expect(topic?.scope).toBe("all")
      expect(
        matchesTopic(
          topic!,
          positive.code,
          positive.title,
          positive.description
        )
      ).toBe(true)
      expect(
        matchesTopic(
          topic!,
          negative.code,
          negative.title,
          negative.description
        )
      ).toBe(false)
    })
  }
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

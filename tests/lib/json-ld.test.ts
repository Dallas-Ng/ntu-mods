import { describe, expect, it } from "vitest"

import {
  absoluteUrl,
  breadcrumbListJsonLd,
  campusMapJsonLd,
  collectionPageJsonLd,
  courseJsonLd,
  faqPageJsonLd,
  organizationJsonLd,
  serializeJsonLd,
  webApplicationJsonLd,
  webPageJsonLd
} from "@/lib/json-ld"

describe("absoluteUrl", () => {
  it("prefixes site-relative paths and leaves absolute URLs alone", () => {
    expect(absoluteUrl("/mods")).toBe("https://ntumods.com/mods")
    expect(absoluteUrl("https://example.com/x")).toBe("https://example.com/x")
  })
})

describe("serializeJsonLd", () => {
  it("cannot be closed early by </script> in a value", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)" })
    expect(out).not.toContain("</script>")
    expect(JSON.parse(out).name).toBe("</script><script>alert(1)")
  })
})

describe("builders", () => {
  it("describes the canonical map and the campus it covers", () => {
    const ld = campusMapJsonLd({
      name: "NTU Campus Map",
      description: "Find rooms and walking routes",
      path: "/maps"
    })
    expect(ld.mainEntity).toMatchObject({
      "@type": "Map",
      url: "https://ntumods.com/maps",
      about: { "@type": "Place" }
    })
  })

  it("preserves whole and fractional academic units in the supported types", () => {
    const course = {
      code: "SC1004",
      title: "Linear Algebra for Computing",
      description: "An introduction to linear algebra."
    }
    expect(courseJsonLd({ ...course, credits: "3.0" }).numberOfCredits).toBe(3)
    expect(courseJsonLd({ ...course, credits: "1.5" }).numberOfCredits).toEqual(
      {
        "@type": "QuantitativeValue",
        value: 1.5,
        unitText: "Academic units"
      }
    )
    expect(courseJsonLd({ ...course, credits: "" })).not.toHaveProperty(
      "numberOfCredits"
    )
  })

  it("webPageJsonLd defaults to WebPage with an absolute url", () => {
    const ld = webPageJsonLd({ name: "N", description: "D", path: "/privacy" })
    expect(ld["@type"]).toBe("WebPage")
    expect(ld.url).toBe("https://ntumods.com/privacy")
  })

  it("numbers breadcrumb items from 1 with absolute urls", () => {
    const ld = breadcrumbListJsonLd([
      { name: "Home", href: "/" },
      { name: "Articles", href: "/articles" }
    ])
    expect(ld["@type"]).toBe("BreadcrumbList")
    expect(ld.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: "https://ntumods.com/"
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Articles",
        item: "https://ntumods.com/articles"
      }
    ])
  })

  it("omits mainEntity on a CollectionPage with no items", () => {
    const ld = collectionPageJsonLd({
      name: "n",
      description: "d",
      path: "/mods"
    })
    expect(ld).not.toHaveProperty("mainEntity")
  })

  it("reports the full count when only the first items are listed", () => {
    const ld = collectionPageJsonLd({
      name: "n",
      description: "d",
      path: "/bde",
      items: [{ name: "AA1001 One", url: "https://ntumods.com/mods/AA1001" }],
      totalItems: 833
    })
    const list = ld.mainEntity as {
      numberOfItems: number
      itemListElement: unknown[]
    }
    expect(list.numberOfItems).toBe(833)
    expect(list.itemListElement).toHaveLength(1)
  })

  it("maps FAQ items to Question/Answer", () => {
    const ld = faqPageJsonLd([{ question: "Q?", answer: "A." }])
    expect(ld.mainEntity).toEqual([
      {
        "@type": "Question",
        name: "Q?",
        acceptedAnswer: { "@type": "Answer", text: "A." }
      }
    ])
  })
})

describe("organizationJsonLd", () => {
  const org = organizationJsonLd()

  it("has the identity fields agents use to resolve the publisher", () => {
    expect(org).toMatchObject({
      "@type": "Organization",
      "@id": "https://ntumods.com/#organization",
      name: "NTUMods",
      url: "https://ntumods.com",
      logo: "https://ntumods.com/logo.png",
      sameAs: ["https://github.com/Dallas-Ng/ntu-mods"]
    })
  })

  it("names a contact point with a type and a public route", () => {
    const points = org.contactPoint as Record<string, string>[]
    expect(points.length).toBeGreaterThan(0)
    for (const point of points) {
      expect(point["@type"]).toBe("ContactPoint")
      expect(point.contactType).toBeTruthy()
      expect(point.url).toMatch(/^https:\/\//)
    }
    expect(points[0].url).toBe("https://ntumods.com/contact")
  })

  it("gives a postal address without a street", () => {
    expect(org.address).toEqual({
      "@type": "PostalAddress",
      addressLocality: "Singapore",
      addressCountry: "SG"
    })
  })
})

describe("webApplicationJsonLd", () => {
  it("is a free SoftwareApplication subtype with an absolute url", () => {
    const app = webApplicationJsonLd({
      path: "https://ntumods.com",
      name: "NTUMods",
      description: "D"
    })
    expect(app).toMatchObject({
      "@type": "WebApplication",
      name: "NTUMods",
      url: "https://ntumods.com",
      applicationCategory: "EducationalApplication",
      offers: { "@type": "Offer", price: "0" }
    })
  })
})

/**
 * Per-page SEO (pages.spec.ts)
 *
 * Tests: for each sampled page: 200 and indexable, meta and social tags,
 * JSON-LD shape for its type, heading outline, images, real content, and an
 * og:image that resolves. Why: these are the tags and markup crawlers rely on,
 * and they break quietly when a template or data change reaches only some
 * pages. How: fetches each page over plain HTTP and parses the raw HTML, so
 * what is checked is what crawlers that skip JS see. One test per page runs
 * every check as a soft assertion, so a failure names the page and each check.
 * Needs: `pnpm build`, a running server and a seeded local D1. Sample: every
 * static page, SEO_SAMPLE per article and module, 5 semesters.
 */

import { expect, test } from "@playwright/test"
import {
  contentProblems,
  headingProblems,
  imageProblems,
  jsonLdProblems,
  meta,
  metaProblems,
  parseSeo,
  warnings,
  type SeoSnapshot
} from "./lib/seo"
import { BASE_URL, pagesUnderTest, type PageRef } from "./lib/urls"

interface Loaded {
  seo: SeoSnapshot
  status: number
  robotsHeader: string
  snapshotHeader: string
}
const loaded = new Map<string, Promise<Loaded>>()

const load = (
  request: import("@playwright/test").APIRequestContext,
  ref: PageRef
): Promise<Loaded> => {
  if (!loaded.has(ref.path)) {
    loaded.set(
      ref.path,
      (async () => {
        const res = await request.get(new URL(ref.path, BASE_URL).toString(), {
          maxRedirects: 0
        })
        const headers = res.headers()
        return {
          seo: parseSeo(await res.text()),
          status: res.status(),
          robotsHeader: headers["x-robots-tag"] ?? "",
          snapshotHeader: headers["x-module-snapshot"] ?? ""
        }
      })()
    )
  }
  return loaded.get(ref.path)!
}

const pages = pagesUnderTest()
const kinds = [...new Set(pages.map((p) => p.kind))]

// One test per page runs every check, each as a soft assertion labelled with
// its name: the page loads once, and a failure still names the page and every
// check that failed, e.g. "Meta tags" under "article > /articles/x".
const ogImages = new Map<string, Promise<string[]>>() // shared by many pages

const checks: Array<
  [string, (l: Loaded, ref: PageRef) => string[] | Promise<string[]>]
> = [
  [
    "Responds 200 and is indexable",
    ({ status, robotsHeader, snapshotHeader }) => [
      ...(status === 200 ? [] : [`status ${status}`]),
      ...(/noindex/i.test(robotsHeader)
        ? [`x-robots-tag: ${robotsHeader}`]
        : []),
      // set by 404.astro on real module pages; must not leak into a 200
      ...(snapshotHeader ? [`leaks x-module-snapshot: ${snapshotHeader}`] : [])
    ]
  ],
  [
    "Meta tags",
    ({ seo }, ref) => {
      for (const w of warnings(seo)) {
        console.warn(`SEO warning ${ref.path}: ${w}`)
        test.info().annotations.push({ type: "warning", description: w })
      }
      return metaProblems(seo, ref)
    }
  ],
  [
    "JSON-LD is valid and matches the page",
    ({ seo }, ref) => jsonLdProblems(seo, ref)
  ],
  ["Heading outline", ({ seo }) => headingProblems(seo)],
  ["Images and subresources", ({ seo }) => imageProblems(seo)],
  [
    "Renders real content without JS",
    ({ seo }, ref) => contentProblems(seo, ref)
  ]
]

for (const kind of kinds) {
  test.describe(kind, () => {
    for (const ref of pages.filter((p) => p.kind === kind)) {
      test(ref.path, async ({ request }) => {
        const loadedPage = await load(request, ref)
        for (const [name, run] of checks) {
          expect.soft(await run(loadedPage, ref), name).toEqual([])
        }

        // og:image must resolve to an image; each URL is fetched once per worker.
        const url = meta(loadedPage.seo, "og:image")
        if (url) {
          // Absolute URL points at the prod host; request the same path here.
          const local = new URL(url).pathname
          if (!ogImages.has(local)) {
            ogImages.set(
              local,
              request.get(local).then((r) => {
                const type = r.headers()["content-type"] ?? ""
                return [
                  ...(r.status() === 200 ? [] : [`${local} -> ${r.status()}`]),
                  ...(type.startsWith("image/")
                    ? []
                    : [`${local} content-type ${type}`])
                ]
              })
            )
          }
          expect
            .soft(await ogImages.get(local), "og:image resolves")
            .toEqual([])
        }
      })
    }
  })
}

/**
 * Site-wide files and routing (site.spec.ts)
 *
 * Tests: robots.txt and the sitemap (well formed, real lastmod, sampled URLs
 * return 200 and are indexable), llms and AI catalog files, the module API,
 * noindex pages, markdown exports, the search endpoint, the IndexNow key,
 * redirects, and 404s. Why: these are the files and status codes crawlers and
 * agents depend on, and they do not belong to any single page. How: plain HTTP
 * requests without following redirects, so a chain or a wrong status shows up.
 * No browser is used. Needs: `pnpm build`, a running server and a seeded local
 * D1. Sample: 60 random sitemap URLs for the status check, everything else in
 * full.
 */

import fs from "node:fs"
import path from "node:path"
import { expect, test } from "@playwright/test"

import { latestOfferings } from "../src/lib/server/db/json-source"
import { sample, SITE, sitemapPaths } from "./lib/urls"

const local = (u: string) => new URL(u, "http://x").pathname
const latestOffering = (code: string) => {
  const offering = latestOfferings().find((o) => o.code === code)
  if (!offering) throw new Error(`No latest offering for ${code}`)
  return offering
}

test.describe("robots and sitemap", () => {
  test("robots.txt allows crawling and names the sitemap", async ({
    request
  }) => {
    const res = await request.get("/robots.txt")
    expect(res.status()).toBe(200)
    const body = await res.text()
    expect(body).toMatch(/^User-agent: \*/m)
    expect(body).not.toMatch(/^Disallow:\s*\/\s*$/m)
    expect(body).not.toMatch(/^Disallow:.*(_astro|\.css|\.js)/m)
    expect(body).toContain(`Sitemap: ${SITE}/sitemap.xml`)
  })

  test("sitemap index and files are well formed with real lastmod", async ({
    request
  }) => {
    const index = await (await request.get("/sitemap.xml")).text()
    const files = [...index.matchAll(/<loc>([^<]+)</g)].map((m) => m[1])
    expect(files.length).toBeGreaterThan(0)
    // Fetch each sitemap file once; both the URL and lastmod checks read these.
    const bodies = await Promise.all(
      files.map(async (f) => {
        const res = await request.get(local(f))
        expect(res.status(), f).toBe(200)
        return [f, await res.text()] as const
      })
    )
    const urls: string[] = []
    const mods: string[] = []
    for (const [f, body] of bodies) {
      const locs = [...body.matchAll(/<loc>([^<]+)</g)].map((m) => m[1])
      expect(locs.length, f).toBeLessThanOrEqual(50_000)
      expect(body, f).not.toMatch(/<changefreq>|<priority>/)
      mods.push(...[...body.matchAll(/<lastmod>([^<]+)</g)].map((m) => m[1]))
      urls.push(...locs)
    }
    expect(urls.filter((u) => !u.startsWith(`${SITE}/`) && u !== SITE)).toEqual(
      []
    )
    expect(urls.length).toBe(new Set(urls).size)
    for (const m of mods) {
      expect(Number.isNaN(Date.parse(m)), m).toBe(false)
      expect(Date.parse(m), m).toBeLessThanOrEqual(Date.now())
    }
    // Articles carry their own dates, so a build-time stamp would show up as
    // one single value across the whole file.
    expect(new Set(mods).size).toBeGreaterThan(1)
  })

  test("random sitemap URLs return 200 and are not noindex", async ({
    request
  }) => {
    const bad: string[] = []
    const paths = sample(sitemapPaths(), 60, "sitemap-status")
    for (let i = 0; i < paths.length; i += 25) {
      await Promise.all(
        paths.slice(i, i + 25).map(async (p) => {
          const res = await request.get(p, { maxRedirects: 0 })
          const robots = res.headers()["x-robots-tag"] ?? ""
          if (res.status() !== 200 || /noindex/i.test(robots)) {
            bad.push(`${p} -> ${res.status()} ${robots}`)
          }
        })
      )
    }
    expect(bad).toEqual([])
  })
})

test.describe("machine-readable files", () => {
  for (const f of ["/llms.txt", "/llms.md"]) {
    test(`${f} serves text and its links resolve`, async ({ request }) => {
      const res = await request.get(f)
      expect(res.status()).toBe(200)
      expect(res.headers()["content-type"]).toMatch(/text\//)
      const body = await res.text()
      expect(body.trim().length).toBeGreaterThan(100)
      const links = [...body.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)]
        .map((m) => m[1])
        .filter((u) => u.startsWith(SITE))
      const bad: string[] = []
      await Promise.all(
        [...new Set(links)].map(async (u) => {
          const r = await request.get(local(u), { maxRedirects: 0 })
          if (r.status() !== 200) bad.push(`${u} -> ${r.status()}`)
        })
      )
      expect(bad).toEqual([])
    })
  }

  test("ai-catalog.json is valid and every entry resolves", async ({
    request
  }) => {
    const res = await request.get("/.well-known/ai-catalog.json")
    expect(res.status()).toBe(200)
    expect(res.headers()["access-control-allow-origin"]).toBe("*")
    const catalog = await res.json()
    expect(catalog.specVersion).toBe("1.0")
    expect(catalog.entries.length).toBeGreaterThan(0)
    const bad: string[] = []
    for (const entry of catalog.entries) {
      expect(entry.identifier).toBeTruthy()
      expect(entry.type).toBeTruthy()
      const r = await request.get(local(entry.url), { maxRedirects: 0 })
      if (r.status() !== 200) bad.push(`${entry.url} -> ${r.status()}`)
    }
    expect(bad).toEqual([])
  })

  test("webmcp.json lists the tools the catalog points at", async ({
    request
  }) => {
    const res = await request.get("/.well-known/webmcp.json")
    expect(res.status()).toBe(200)
    const { tools } = await res.json()
    expect(tools.length).toBeGreaterThan(0)
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z][a-z0-9_]*$/)
      expect(tool.description).toMatch(/\S/)
      expect(tool.inputSchema.type).toBe("object")
    }
  })

  test("/api/modules/:code returns a module, is noindex, and canonicalises", async ({
    request
  }) => {
    const ok = await request.get("/api/modules/SC1003")
    expect(ok.status()).toBe(200)
    expect(ok.headers()["x-robots-tag"]).toContain("noindex")
    expect(await ok.json()).toMatchObject({ code: "SC1003" })
    const missing = await request.get("/api/modules/NOPE9999")
    expect(missing.status()).toBe(404)
    expect(missing.headers()["x-robots-tag"]).toContain("noindex")
    for (const variant of [
      "/api/modules/sc1003",
      "/api/modules/SC1003?foo=1"
    ]) {
      const res = await request.get(variant, { maxRedirects: 0 })
      expect(res.status(), variant).toBe(308)
      expect(local(res.headers().location ?? ""), variant).toBe(
        "/api/modules/SC1003"
      )
    }
  })

  test("markdown exports serve known modules and 404 unknown ones", async ({
    request
  }) => {
    const sc1003 = latestOffering("SC1003")
    const exports = [
      "/mods/SC1003.md",
      `/mods/SC1003/${sc1003.year}/${sc1003.semester}.md`
    ]
    for (const p of exports) {
      const res = await request.get(p)
      expect(res.status(), p).toBe(200)
      expect(res.headers()["content-type"], p).toContain("text/markdown")
      expect(res.headers()["x-robots-tag"], p).toContain("noindex")
      expect(res.headers()["content-signal"], p).toBeTruthy()
      expect(await res.text(), p).toContain("SC1003")
    }
    const missing = await request.get("/mods/ZZZ9999.md")
    expect(missing.status()).toBe(404)
    expect(missing.headers()["content-type"]).toContain("text/markdown")
    expect(missing.headers()["x-robots-tag"]).toContain("noindex")
    const staticMd = await request.get("/mods.md")
    expect(staticMd.status()).toBe(200)
    expect((await staticMd.text()).trim().length).toBeGreaterThan(0)
  })

  test("/.well-known/search needs q and serves markdown results", async ({
    request
  }) => {
    const missing = await request.get("/.well-known/search")
    expect(missing.status()).toBe(400)
    expect(missing.headers()["x-robots-tag"]).toContain("noindex")
    const res = await request.get("/.well-known/search?q=SC1003")
    expect(res.status()).toBe(200)
    expect(res.headers()["content-type"]).toContain("text/markdown")
    expect(res.headers()["x-robots-tag"]).toContain("noindex")
    expect(res.headers()["accept-query"]).toBe("text/plain")
    expect(await res.text()).toContain("SC1003")
  })

  test("IndexNow key file is served and matches its name", async ({
    request
  }) => {
    const key = fs
      .readdirSync("public")
      .find((f) => /^[0-9a-f]{32}\.txt$/.test(f))
    expect(key, "no IndexNow key in public/").toBeTruthy()
    const res = await request.get(`/${key}`)
    expect(res.status()).toBe(200)
    expect((await res.text()).trim()).toBe(path.parse(key!).name)
  })
})

test.describe("noindex pages", () => {
  test("noindex pages stay out of the sitemap and advertise noindex", async ({
    request
  }) => {
    const paths = sitemapPaths()
    for (const p of ["/share", "/screenshot"]) {
      const res = await request.get(p, { maxRedirects: 0 })
      expect(res.status(), p).toBe(200)
      expect(await res.text(), p).toMatch(
        /<meta name="robots" content="noindex/
      )
      expect(paths, p).not.toContain(p)
    }
    const cmd = await request.get("/cmd", { maxRedirects: 0 })
    expect(cmd.status(), "/cmd").toBe(404)
    expect(cmd.headers()["x-robots-tag"], "/cmd").toContain("noindex")
    expect(paths, "/cmd").not.toContain("/cmd")
  })
})

// Mirrors `redirects` in astro.config.mjs, plus the lowercase module-code
// redirect from the middleware.
const ee3011 = latestOffering("EE3011")
const EE3011_LATEST = `/mods/EE3011/${ee3011.year}/${ee3011.semester}`
const REDIRECTS: [string, string][] = [
  ["/stars", "/timetable"],
  ["/mod", "/mods"],
  ["/help", "/faq"],
  ["/fgo", "/tools/fgo-optimiser"],
  ["/developers/webmcp/examples", "/developers/webmcp"],
  ["/mods/ee3011", "/mods/EE3011"],
  [`/mods/ee3011/${ee3011.year}/${ee3011.semester}`, EE3011_LATEST]
]

test.describe("redirects", () => {
  test("legacy and lowercase paths redirect in one 301 hop to a 200", async ({
    request
  }) => {
    const bad: string[] = []
    await Promise.all(
      REDIRECTS.map(async ([from, to]) => {
        const res = await request.get(from, { maxRedirects: 0 })
        const where = res.headers().location
        if (res.status() !== 301 || !where || local(where) !== to) {
          bad.push(`${from} -> ${res.status()} ${where} (want 301 ${to})`)
          return
        }
        const next = await request.get(to, { maxRedirects: 0 })
        if (next.status() !== 200) bad.push(`${to} -> ${next.status()}`)
      })
    )
    expect(bad).toEqual([])
  })

  test("trailing slash does not create a duplicate or a chain", async ({
    request
  }) => {
    const res = await request.get("/mods/", { maxRedirects: 0 })
    if (res.status() === 200) {
      expect(await res.text()).toContain(`rel="canonical" href="${SITE}/mods"`)
    } else {
      // 307 is what Cloudflare's asset layer sends for the slash variant.
      expect([301, 307, 308]).toContain(res.status())
      const next = await request.get(local(res.headers().location), {
        maxRedirects: 0
      })
      expect(next.status()).toBe(200)
    }
  })
})

test.describe("404 handling", () => {
  const MISSING = [
    "/definitely-not-a-page",
    "/mods/ZZZ9999",
    "/mods/EE3011/1999/9",
    "/articles/definitely-not-an-article"
  ]
  test("missing pages are real 404s, noindex, with no canonical", async ({
    request
  }) => {
    for (const p of MISSING) {
      const res = await request.get(p, { maxRedirects: 0 })
      expect(res.status(), p).toBe(404)
      const html = await res.text()
      expect(html, p).toMatch(/<meta name="robots" content="noindex/)
      expect(html, p).not.toMatch(/rel="canonical"/)
      // set by 404.astro on real module pages; must never reach a real 404
      expect(res.headers()["x-module-snapshot"], p).toBeUndefined()
    }
  })
})

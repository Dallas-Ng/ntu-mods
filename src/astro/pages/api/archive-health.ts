import type { APIRoute } from "astro"
import { env } from "cloudflare:workers"

import { json } from "@/lib/server/json"
import { latestSemester, latestYear } from "@/lib/semesters"

export const prerender = false

interface ArchiveManifest {
  commit: string | null
  builtAt: string
  latestSemester: string
  offeringCount: number
  samplePath: string | null
  cssHref: string | null
}

interface Probe {
  path: string
  status: number
  ok: boolean
  contentType?: string | null
}

interface ArchiveHealth {
  ok: boolean
  status: number
  issues: string[]
  main: { latestSemester: string }
  archive: ArchiveManifest | null
  probes: {
    html: Probe | null
    markdown: Probe | null
    css: Probe | null
  }
}

const ARCHIVE_ORIGIN = "https://archive"
const MANIFEST_URL = `${ARCHIVE_ORIGIN}/_archive-manifest.json`

function isRelativePath(path: unknown): path is string {
  return (
    typeof path === "string" && path.startsWith("/") && !path.startsWith("//")
  )
}

async function fetchFromArchive(
  archive: NonNullable<WorkerEnv["ARCHIVE"]>,
  url: string
): Promise<{ response: Response | null; error: string | null }> {
  try {
    return { response: await archive.fetch(url), error: null }
  } catch (error) {
    console.error("[api/archive-health] fetch failed", error)
    return { response: null, error: "archive fetch failed" }
  }
}

export async function checkArchiveHealth(
  archive: WorkerEnv["ARCHIVE"],
  expectedLatestSemester: string
): Promise<ArchiveHealth> {
  const issues: string[] = []
  const main = { latestSemester: expectedLatestSemester }
  const emptyProbes = { html: null, markdown: null, css: null }

  if (!archive) {
    return {
      ok: false,
      status: 503,
      issues: ["ARCHIVE service binding is not configured"],
      main,
      archive: null,
      probes: emptyProbes
    }
  }

  const manifestResponse = await fetchFromArchive(archive, MANIFEST_URL)
  if (!manifestResponse.response || manifestResponse.error) {
    return {
      ok: false,
      status: 503,
      issues: [
        `manifest_fetch: ${manifestResponse.error ?? "no response from archive"}`
      ],
      main,
      archive: null,
      probes: emptyProbes
    }
  }
  if (manifestResponse.response.status !== 200) {
    return {
      ok: false,
      status: 503,
      issues: [`manifest_fetch: HTTP ${manifestResponse.response.status}`],
      main,
      archive: null,
      probes: emptyProbes
    }
  }

  let manifest: ArchiveManifest | null = null
  try {
    const parsed = await manifestResponse.response.json()
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      throw new Error("manifest is not an object")
    manifest = parsed as ArchiveManifest
  } catch (error) {
    console.error("[api/archive-health] manifest parse failed", error)
    return {
      ok: false,
      status: 503,
      issues: ["manifest_invalid: invalid JSON"],
      main,
      archive: null,
      probes: emptyProbes
    }
  }

  if (manifest.latestSemester !== expectedLatestSemester) {
    issues.push(
      `semester_mismatch: archive=${manifest.latestSemester} expected=${expectedLatestSemester}`
    )
  }

  const rawSamplePath = manifest.samplePath
  const rawCssHref = manifest.cssHref
  const samplePath = isRelativePath(rawSamplePath) ? rawSamplePath : null
  const invalidSamplePath = !!rawSamplePath && !samplePath
  const markdownPath = samplePath ? `${samplePath}.md` : null
  const cssHref = isRelativePath(rawCssHref) ? rawCssHref : null
  const invalidCssHref = !!rawCssHref && !cssHref

  const [htmlResult, markdownResult, cssResult] = await Promise.all([
    samplePath
      ? fetchFromArchive(archive, new URL(samplePath, ARCHIVE_ORIGIN).href)
      : Promise.resolve({ response: null, error: "missing samplePath" }),
    markdownPath
      ? fetchFromArchive(archive, new URL(markdownPath, ARCHIVE_ORIGIN).href)
      : Promise.resolve({ response: null, error: "missing samplePath" }),
    cssHref
      ? fetchFromArchive(archive, new URL(cssHref, ARCHIVE_ORIGIN).href)
      : Promise.resolve({ response: null, error: null })
  ])

  let htmlProbe: Probe | null = null
  if (!samplePath) {
    issues.push(
      invalidSamplePath
        ? `html_probe: ${String(rawSamplePath)} is not a relative path`
        : "html_probe: manifest is missing samplePath"
    )
  } else if (!htmlResult.response || htmlResult.error) {
    issues.push(
      `html_probe: ${samplePath} failed (${htmlResult.error ?? "no response"})`
    )
    htmlProbe = { path: samplePath, status: 0, ok: false }
  } else {
    const ok = htmlResult.response.status === 200
    htmlProbe = { path: samplePath, status: htmlResult.response.status, ok }
    if (!ok)
      issues.push(
        `html_probe: ${samplePath} returned HTTP ${htmlResult.response.status}`
      )
  }

  let markdownProbe: Probe | null = null
  if (!markdownPath) {
    // Already reported via the missing samplePath issue above.
  } else if (!markdownResult.response || markdownResult.error) {
    issues.push(
      `markdown_probe: ${markdownPath} failed (${markdownResult.error ?? "no response"})`
    )
    markdownProbe = {
      path: markdownPath,
      status: 0,
      ok: false,
      contentType: null
    }
  } else {
    const status = markdownResult.response.status
    const contentType = markdownResult.response.headers.get("content-type")
    const ok = status === 200 && (contentType ?? "").includes("text/markdown")
    markdownProbe = { path: markdownPath, status, ok, contentType }
    if (status !== 200)
      issues.push(`markdown_probe: ${markdownPath} returned HTTP ${status}`)
    else if (!(contentType ?? "").includes("text/markdown"))
      issues.push(
        `markdown_probe: ${markdownPath} content-type ${contentType ?? "missing"} is not text/markdown`
      )
  }

  let cssProbe: Probe | null = null
  if (invalidCssHref) {
    issues.push(`css_probe: ${String(rawCssHref)} is not a relative path`)
  } else if (cssHref) {
    if (!cssResult.response || cssResult.error) {
      issues.push(
        `css_probe: ${cssHref} failed (${cssResult.error ?? "no response"})`
      )
      cssProbe = { path: cssHref, status: 0, ok: false }
    } else {
      const ok = cssResult.response.status === 200
      cssProbe = { path: cssHref, status: cssResult.response.status, ok }
      if (!ok)
        issues.push(
          `css_probe: ${cssHref} returned HTTP ${cssResult.response.status}`
        )
    }
  }

  return {
    ok: issues.length === 0,
    status: issues.length === 0 ? 200 : 503,
    issues,
    main,
    archive: manifest,
    probes: { html: htmlProbe, markdown: markdownProbe, css: cssProbe }
  }
}

export const GET: APIRoute = async () => {
  const expectedLatestSemester = `${latestYear}_${latestSemester}`
  const health = await checkArchiveHealth(env.ARCHIVE, expectedLatestSemester)
  return json(health, health.status, { "Cache-Control": "no-store" })
}

#!/usr/bin/env node
/**
 * Post-deploy smoke test for the archive proxy (src/worker.ts).
 *
 * Node scripts/verify-archive.mjs [--url https://ntumods.com]
 *
 * Checks that a real archived offering is served from the archive worker
 * (X-Archive-Hit), that its HTML has no D1 fallback marker
 * (X-Archive-Fallback), that its /_astro/* assets resolve, and that the
 * Markdown twin is served. Zero npm dependencies so it can run in a minimal CI
 * job.
 */

const DEFAULT_ORIGIN = "https://ntumods.com"

function parseOrigin(argv) {
  let value = DEFAULT_ORIGIN
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--url") {
      value = argv[++i]
    } else if (arg.startsWith("--url=")) {
      value = arg.slice("--url=".length)
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }
  if (!value) throw new Error("Missing value for --url")
  return value.replace(/\/+$/, "")
}

const results = []

function check(name, ok, detail = "") {
  results.push({ name, ok })
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`)
  return ok
}

async function fetchWithCheck(name, url, init) {
  let res
  try {
    res = await fetch(url, init)
  } catch (error) {
    check(name, false, `request failed: ${String(error)}`)
    return null
  }
  if (!res.ok) {
    check(name, false, `HTTP ${res.status}`)
  } else {
    check(name, true, `${res.status}`)
  }
  return res
}

async function main() {
  const origin = parseOrigin(process.argv.slice(2))
  console.log(`Verifying archive proxy at ${origin}`)

  // 1. Archive health + sample path.
  const healthUrl = `${origin}/api/archive-health`
  const healthRes = await fetchWithCheck("archive-health", healthUrl)
  if (!healthRes) process.exit(1)
  let health
  try {
    health = await healthRes.json()
  } catch (error) {
    check("archive-health JSON", false, String(error))
    process.exit(1)
  }
  const healthOk = health?.ok === true
  check("archive-health ok", healthOk, `ok=${String(health?.ok)}`)
  const samplePath = health?.archive?.samplePath
  if (
    !healthOk ||
    typeof samplePath !== "string" ||
    !samplePath.startsWith("/")
  ) {
    check("archive-health samplePath", false, String(samplePath))
    process.exit(1)
  }
  check("archive-health samplePath", true, samplePath)

  // 2. Archived offering HTML, hit header, no fallback header, asset links.
  const pageUrl = `${origin}${samplePath}`
  const pageRes = await fetchWithCheck("offering HTML", pageUrl)
  if (!pageRes) process.exit(1)
  check(
    "offering X-Archive-Hit",
    pageRes.headers.get("x-archive-hit") === "1",
    `x-archive-hit=${pageRes.headers.get("x-archive-hit")}`
  )
  const fallbackHeader = pageRes.headers.get("x-archive-fallback")
  check(
    "offering no X-Archive-Fallback",
    fallbackHeader === null,
    fallbackHeader === null ? "" : `x-archive-fallback=${fallbackHeader}`
  )
  const html = await pageRes.text()
  const assetPaths = new Set()
  const assetPattern = /(?:\b(?:href|src)\s*=\s*["'])(\/_astro\/[^"'?#\s]+)/gi
  for (const match of html.matchAll(assetPattern)) {
    assetPaths.add(match[1])
  }
  check(
    "offering has /_astro assets",
    assetPaths.size > 0,
    `${assetPaths.size} found`
  )
  for (const assetPath of [...assetPaths].sort()) {
    await fetchWithCheck(`asset HEAD ${assetPath}`, `${origin}${assetPath}`, {
      method: "HEAD"
    })
  }

  // 3. Archived Markdown twin.
  const mdUrl = `${origin}${samplePath}.md`
  const mdRes = await fetchWithCheck("offering Markdown", mdUrl)
  if (mdRes) {
    check(
      "Markdown X-Archive-Hit",
      mdRes.headers.get("x-archive-hit") === "1",
      `x-archive-hit=${mdRes.headers.get("x-archive-hit")}`
    )
    const contentType = mdRes.headers.get("content-type") ?? ""
    check(
      "Markdown content-type",
      contentType.toLowerCase().includes("text/markdown"),
      contentType
    )
  }

  const failed = results.filter((r) => !r.ok)
  console.log(
    `\n${failed.length === 0 ? "All checks passed" : `${failed.length} check(s) failed`} (${results.length} total)`
  )
  if (failed.length > 0) process.exit(1)
}

main().catch((error) => {
  console.error(`Unexpected error: ${String(error)}`)
  process.exit(1)
})

/**
 * Writes src/data/site-changes.json: every merged pull request, for the
 * changelog. Run by build-static-data.mts.
 *
 * Workers Builds and CI check out a shallow clone, so the history comes from a
 * throwaway clone without file contents (about 1 MB and two seconds). The
 * checkout itself is not deepened: build-sitemap.mts and data-updates.ts read
 * its shallowness to decide whether git file dates can be trusted.
 */

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { siteConfig } from "../src/config/site.ts"
import {
  parseAnnounced,
  parseSiteChange,
  type SiteChange
} from "../src/lib/site-changes.ts"
import { toSingaporeIsoDate } from "../src/lib/singapore-time.ts"

const ROOT = path.join(import.meta.dirname, "..")
const OUT = path.join(ROOT, "src/data/site-changes.json")

const CHANGELOG_FILE = "src/config/changelog-data.tsx"

const git = (args: string[], cwd = ROOT, input?: string) =>
  execFileSync("git", args, {
    cwd,
    input,
    encoding: "utf8",
    timeout: 60_000,
    maxBuffer: 32 * 1024 * 1024,
    // Fail rather than wait for a login if the repository cannot be read.
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
  })

const readAnnounced = (cwd?: string) =>
  parseAnnounced(
    git(
      [
        "log",
        "--format=@%cI%x09%s",
        "-Gcategory:",
        "--patch",
        "--unified=0",
        "--no-renames",
        "--",
        CHANGELOG_FILE
      ],
      cwd
    )
  )

const readHistory = (cwd?: string) => ({
  log: git(["log", "--format=%cI%x09%s"], cwd),
  announced: readAnnounced(cwd)
})

function readFullHistory() {
  if (git(["rev-parse", "--is-shallow-repository"]).trim() === "false") {
    return readHistory()
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ntumods-history-"))
  try {
    git([
      "clone",
      "--quiet",
      "--bare",
      "--single-branch",
      "--filter=blob:none",
      `${siteConfig.links.repo}.git`,
      dir
    ])
    // Every version of the changelog in one request: git would otherwise fetch
    // them one at a time while it compares them.
    const versions = git(
      [
        "log",
        "--raw",
        "--no-abbrev",
        "--no-renames",
        "--format=",
        "--",
        CHANGELOG_FILE
      ],
      dir
    ).match(/\b(?!0{40})[0-9a-f]{40}\b/g)
    git(
      [
        "fetch",
        "--quiet",
        "--no-tags",
        "--filter=blob:none",
        "--stdin",
        "origin"
      ],
      dir,
      [...new Set(versions)].join("\n")
    )
    return readHistory(dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

export function writeSiteChanges() {
  let changes: SiteChange[] = []
  try {
    const { log, announced } = readFullHistory()
    changes = log.split("\n").flatMap((line) => {
      const [committed, subject = ""] = line.split("\t")
      const date = committed && toSingaporeIsoDate(committed)
      const change = date ? parseSiteChange(subject, date) : undefined
      if (!change) return []
      return [announced.has(subject) ? { ...change, announced: true } : change]
    })
  } catch (error) {
    // Not worth failing a deploy: the changelog still has its main updates.
    console.warn(
      "  Could not read the git history, so the changelog will miss its smaller changes:",
      error instanceof Error ? error.message : error
    )
  }
  fs.writeFileSync(OUT, JSON.stringify(changes))
  console.log(`  Built site-changes.json (${changes.length} changes)`)
}

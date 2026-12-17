import { env } from "cloudflare:workers"

export type RunOutcome =
  "changed" | "no-change" | "check-failed" | "failed" | "running" | "cancelled"

export interface ScrapeRun {
  id: number
  url: string
  event: string
  startedAt: string
  durationMs: number | null
  outcome: RunOutcome
  failedStep: string | null
}

export interface CheckReportSemester {
  acadsem: string
  ok: boolean
  diffs: {
    kind: string
    live: number
    next: number
    added: number
    removed: number
    changed: number
  }[]
  notes: string[]
  problems: string[]
  moreProblems: number
}

export interface ScrapeStatus {
  runs: ScrapeRun[] | { error: string }
  nextRunAt: string
  pullRequest:
    | {
        number: number
        url: string
        title: string
        updatedAt: string
        report: CheckReportSemester[]
      }
    | null
    | { error: string }
}

interface WorkflowRun {
  id: number
  html_url: string
  event: string
  status: string
  conclusion: string | null
  run_started_at: string
  updated_at: string
}

interface WorkflowStep {
  name?: string
  conclusion?: string | null
}

interface WorkflowJobs {
  jobs?: { steps?: WorkflowStep[] }[]
}

interface PullRequest {
  number: number
  html_url: string
  title: string
  updated_at: string
  body: string | null
}

const API_BASE = "https://api.github.com/repos/Dallas-Ng/ntu-mods"
const CACHE_MS = 60_000
const DIFF_RE = /^(\w+): live (\d+) -> new (\d+) \| \+(\d+) -(\d+) ~(\d+)$/

let cache: { at: number; value: ScrapeStatus } | null = null

export function resetScrapeCacheForTests(): void {
  cache = null
}

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ntumods-command-center"
  }
  if (env.GITHUB_READ_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_READ_TOKEN}`
  }
  return headers
}

async function githubGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: githubHeaders(),
    signal: AbortSignal.timeout(5000)
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = (await res.json()) as { message?: unknown }
      if (typeof body.message === "string" && body.message)
        detail = body.message
    } catch {
      // Keep the status text when the error body is not JSON.
    }
    throw new Error(
      detail ? `GitHub ${res.status}: ${detail}` : `GitHub ${res.status}`
    )
  }
  return (await res.json()) as T
}

/**
 * Hour (UTC) of the data refresh cron in .github/workflows/data-refresh.yml ("0
 * 0 * * *", 08:00 SGT).
 */
const REFRESH_HOUR_UTC = 0

/** Next scheduled refresh strictly after `now`. */
function nextRunAt(now: number): string {
  const date = new Date(now)
  const candidate = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    REFRESH_HOUR_UTC,
    0,
    0,
    0
  )
  const next = candidate > now ? candidate : candidate + 24 * 60 * 60 * 1000
  return new Date(next).toISOString()
}

function classifyRun(
  run: WorkflowRun,
  jobs: WorkflowJobs | undefined
): { outcome: RunOutcome; failedStep: string | null } {
  if (run.status !== "completed") {
    return { outcome: "running", failedStep: null }
  }
  if (run.conclusion === "cancelled") {
    return { outcome: "cancelled", failedStep: null }
  }

  const steps = (jobs?.jobs ?? []).flatMap((job) => job.steps ?? [])
  const failed = steps.filter((step) => step.conclusion === "failure")
  // The first step that runs the scraper ("Scrape, check and sync into
  // src/data/api"); its failure is the scraper's safety check refusing data.
  const isScrapeStep = (step: WorkflowStep) =>
    step.name?.startsWith("Scrape") ?? false
  if (failed.some(isScrapeStep)) {
    return { outcome: "check-failed", failedStep: null }
  }
  const otherFailed = failed.find((step) => !isScrapeStep(step))
  if (otherFailed) {
    return { outcome: "failed", failedStep: otherFailed.name ?? null }
  }
  if (run.conclusion !== "success") {
    return { outcome: "failed", failedStep: null }
  }

  const prStep = steps.find(
    (step) => step.name === "Open or update pull request"
  )
  if (prStep?.conclusion === "success") {
    return { outcome: "changed", failedStep: null }
  }
  return { outcome: "no-change", failedStep: null }
}

async function readRuns(): Promise<ScrapeRun[] | { error: string }> {
  try {
    const data = await githubGet<{ workflow_runs?: WorkflowRun[] }>(
      "/actions/workflows/data-refresh.yml/runs?per_page=10"
    )
    const runs = (data.workflow_runs ?? []).slice(0, 10)
    const needingJobs = runs.filter(
      (run) => run.status === "completed" && run.conclusion !== "cancelled"
    )
    const jobResponses = await Promise.all(
      needingJobs.map((run) =>
        githubGet<WorkflowJobs>(`/actions/runs/${run.id}/jobs`)
      )
    )
    const jobsById = new Map<number, WorkflowJobs>()
    needingJobs.forEach((run, index) => {
      jobsById.set(run.id, jobResponses[index] ?? {})
    })

    return runs.map((run) => {
      const startedMs = Date.parse(run.run_started_at)
      const updatedMs = Date.parse(run.updated_at)
      const durationMs =
        run.status === "completed" &&
        Number.isFinite(startedMs) &&
        Number.isFinite(updatedMs)
          ? updatedMs - startedMs
          : null
      const { outcome, failedStep } = classifyRun(run, jobsById.get(run.id))
      return {
        id: run.id,
        url: run.html_url,
        event: run.event,
        startedAt: run.run_started_at,
        durationMs,
        outcome,
        failedStep
      }
    })
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

function firstFencedBlock(body: string): string {
  const lines = body.split(/\r?\n/)
  let inBlock = false
  const collected: string[] = []
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (inBlock) break
      inBlock = true
      continue
    }
    if (inBlock) collected.push(line)
  }
  return collected.join("\n")
}

export function parseCheckReport(text: string): CheckReportSemester[] {
  const sections: CheckReportSemester[] = []
  let current: CheckReportSemester | null = null

  for (const raw of text.split(/\r?\n/)) {
    const header = /^\[Check\] (\S+)/.exec(raw)
    if (header) {
      current = {
        acadsem: header[1] ?? "",
        ok: false,
        diffs: [],
        notes: [],
        problems: [],
        moreProblems: 0
      }
      sections.push(current)
      continue
    }
    if (!current) continue

    const line = raw.trim()
    if (line.startsWith("note:")) {
      const value = line.slice("note:".length).trim()
      const diff = DIFF_RE.exec(value)
      if (diff) {
        current.diffs.push({
          kind: diff[1] ?? "",
          live: Number(diff[2]),
          next: Number(diff[3]),
          added: Number(diff[4]),
          removed: Number(diff[5]),
          changed: Number(diff[6])
        })
      } else {
        current.notes.push(value)
      }
    } else if (line.startsWith("PROBLEM:")) {
      current.problems.push(line.slice("PROBLEM:".length).trim())
    } else if (/^\.\.\. and \d+ more problems$/.test(line)) {
      const count = /^\.\.\. and (\d+) more problems$/.exec(line)?.[1]
      current.moreProblems = Number(count ?? 0)
    } else if (line.startsWith("OK")) {
      current.ok = true
    } else if (/^\d+ problem\(s\)/.test(line)) {
      current.ok = false
    }
  }

  return sections
}

async function readPullRequest(): Promise<ScrapeStatus["pullRequest"]> {
  try {
    const pulls = await githubGet<PullRequest[]>(
      "/pulls?head=Dallas-Ng:data/auto-refresh&state=open&per_page=1"
    )
    const pr = pulls[0]
    if (!pr) return null
    const body = typeof pr.body === "string" ? pr.body : ""
    return {
      number: pr.number,
      url: pr.html_url,
      title: pr.title,
      updatedAt: pr.updated_at,
      report: parseCheckReport(firstFencedBlock(body))
    }
  } catch (error) {
    return { error: errorMessage(error) }
  }
}

export async function getScrapeStatus(now = Date.now()): Promise<ScrapeStatus> {
  if (cache && now >= cache.at && now - cache.at < CACHE_MS) {
    return cache.value
  }

  const [runs, pullRequest] = await Promise.all([readRuns(), readPullRequest()])
  const value: ScrapeStatus = {
    runs,
    nextRunAt: nextRunAt(now),
    pullRequest
  }
  cache = { at: now, value }
  return value
}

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
interface Jobs {
  jobs?: { steps?: WorkflowStep[] }[]
}
interface PullRequest {
  number: number
  html_url: string
  title: string
  updated_at: string
  body: string | null
}
const API = "https://api.github.com/repos/Dallas-Ng/ntu-mods"
const CACHE_MS = 5 * 60_000
const DIFF_RE = /^(\w+): live (\d+) -> new (\d+) \| \+(\d+) -(\d+) ~(\d+)$/
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
let cache: { at: number; value: ScrapeStatus } | null = null
async function githubGet<T>(path: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ntumods-command-center"
  }
  if (env.GITHUB_READ_TOKEN)
    headers.Authorization = `Bearer ${env.GITHUB_READ_TOKEN}`
  const res = await fetch(`${API}${path}`, {
    headers,
    signal: AbortSignal.timeout(4000)
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: unknown }
    const detail =
      typeof body.message === "string" && body.message
        ? body.message
        : res.statusText
    throw new Error(`GitHub ${res.status}${detail ? `: ${detail}` : ""}`)
  }
  return (await res.json()) as T
}
function nextRunAt(now: number): string {
  const date = new Date(now)
  const midnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  )
  return new Date(
    midnight > now ? midnight : midnight + 86_400_000
  ).toISOString()
}
function classifyRun(
  run: WorkflowRun,
  jobs?: Jobs
): { outcome: RunOutcome; failedStep: string | null } {
  if (run.status !== "completed")
    return { outcome: "running", failedStep: null }
  if (run.conclusion === "cancelled")
    return { outcome: "cancelled", failedStep: null }
  const steps = (jobs?.jobs ?? []).flatMap((job) => job.steps ?? [])
  const failed = steps.filter((step) => step.conclusion === "failure")
  const isScrape = (step: WorkflowStep) =>
    step.name?.startsWith("Scrape") ?? false
  if (failed.some(isScrape))
    return { outcome: "check-failed", failedStep: null }
  const other = failed.find((step) => !isScrape(step))
  if (other) return { outcome: "failed", failedStep: other.name ?? null }
  if (run.conclusion !== "success")
    return { outcome: "failed", failedStep: null }
  const pr = steps.find((step) => step.name === "Open or update pull request")
  return {
    outcome: pr?.conclusion === "success" ? "changed" : "no-change",
    failedStep: null
  }
}
async function readRuns(): Promise<ScrapeRun[] | { error: string }> {
  try {
    const data = await githubGet<{ workflow_runs?: WorkflowRun[] }>(
      "/actions/workflows/data-refresh.yml/runs?per_page=5"
    )
    const runs = (data.workflow_runs ?? []).slice(0, 5)
    const jobs = new Map<number, Jobs>()
    await Promise.all(
      runs
        .filter(
          (run) => run.status === "completed" && run.conclusion !== "cancelled"
        )
        .map(async (run) => {
          try {
            jobs.set(
              run.id,
              await githubGet<Jobs>(`/actions/runs/${run.id}/jobs`)
            )
          } catch {
            /* Fall back to the conclusion. */
          }
        })
    )
    return runs.map((run) => {
      const start = Date.parse(run.run_started_at)
      const end = Date.parse(run.updated_at)
      const durationMs =
        run.status === "completed" &&
        Number.isFinite(start) &&
        Number.isFinite(end)
          ? end - start
          : null
      return {
        id: run.id,
        url: run.html_url,
        event: run.event,
        startedAt: run.run_started_at,
        durationMs,
        ...classifyRun(run, jobs.get(run.id))
      }
    })
  } catch (error) {
    return { error: msg(error) }
  }
}
function firstFencedBlock(body: string): string {
  const lines = body.split(/\r?\n/)
  const start = lines.findIndex((line) => line.trim().startsWith("```"))
  if (start === -1) return ""
  const end = lines.findIndex(
    (line, index) => index > start && line.trim().startsWith("```")
  )
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n")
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
      const value = line.slice(5).trim()
      const match = DIFF_RE.exec(value)
      if (match)
        current.diffs.push({
          kind: match[1] ?? "",
          live: Number(match[2]),
          next: Number(match[3]),
          added: Number(match[4]),
          removed: Number(match[5]),
          changed: Number(match[6])
        })
      else current.notes.push(value)
    } else if (line.startsWith("PROBLEM:"))
      current.problems.push(line.slice(8).trim())
    else if (/^\.\.\. and \d+ more problems$/.test(line))
      current.moreProblems = Number(
        /^\.\.\. and (\d+) more problems$/.exec(line)?.[1] ?? 0
      )
    else if (line.startsWith("OK")) current.ok = true
    else if (/^\d+ problem\(s\)/.test(line)) current.ok = false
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
    return {
      number: pr.number,
      url: pr.html_url,
      title: pr.title,
      updatedAt: pr.updated_at,
      report: parseCheckReport(
        firstFencedBlock(typeof pr.body === "string" ? pr.body : "")
      )
    }
  } catch (error) {
    return { error: msg(error) }
  }
}
export async function getScrapeStatus(now = Date.now()): Promise<ScrapeStatus> {
  if (cache && now >= cache.at && now - cache.at < CACHE_MS) return cache.value
  const [runs, pullRequest] = await Promise.all([readRuns(), readPullRequest()])
  const value: ScrapeStatus = { runs, nextRunAt: nextRunAt(now), pullRequest }
  cache = { at: now, value }
  return value
}

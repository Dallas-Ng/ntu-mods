import { env } from "cloudflare:workers"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  getScrapeStatus,
  parseCheckReport,
  resetScrapeCacheForTests
} from "@/lib/server/admin/scrapes"

const REPORT = [
  "Downloading mdata for 2026;2...",
  "[Check] 2026;2",
  "  note: mdata: live 1150 -> new 1152 | +3 -1 ~12",
  "  note: indexes: live 980 -> new 981 | +2 -1 ~5",
  "  note: exams: live 410 -> new 410 | +0 -0 ~1",
  "  note: 14 slots with no scheduled day (day=0)",
  "  OK - safe to publish",
  "[Check] 2026;1",
  "  note: mdata: live 1100 -> new 900 | +0 -200 ~0",
  "  PROBLEM: mdata: new total 900 is below 80% of live 1100, looks like a portal failure",
  "  PROBLEM: exams ab1234: day=0",
  "  ... and 3 more problems",
  "  52 problem(s) - do not publish"
].join("\n")

const PR_BODY = [
  "Automated data refresh.",
  "",
  "```",
  REPORT,
  "```",
  "",
  "Notes after the block."
].join("\n")

interface StubOptions {
  runs?: unknown[]
  runsError?: { status: number; body: unknown }
  jobs?: Record<number, unknown>
  pulls?: unknown[]
}

function stubGithub(options: StubOptions = {}) {
  const fetchMock = vi.fn(
    async (input: string | URL | Request, _init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url

      if (url.includes("/actions/workflows/data-refresh.yml/runs")) {
        if (options.runsError) {
          return Response.json(options.runsError.body, {
            status: options.runsError.status
          })
        }
        return Response.json({ workflow_runs: options.runs ?? [] })
      }

      const jobMatch = /\/actions\/runs\/(\d+)\/jobs/.exec(url)
      if (jobMatch) {
        return Response.json(
          options.jobs?.[Number(jobMatch[1])] ?? { jobs: [] }
        )
      }

      if (url.includes("/pulls?")) {
        return Response.json(options.pulls ?? [])
      }

      return new Response("not found", { status: 404 })
    }
  )
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

const startedCalls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls as unknown as [string, RequestInit][]

beforeEach(() => {
  resetScrapeCacheForTests()
})

afterEach(() => {
  vi.unstubAllGlobals()
  resetScrapeCacheForTests()
  delete env.GITHUB_READ_TOKEN
})

describe("parseCheckReport", () => {
  it("parses a realistic two-semester check report", () => {
    expect(parseCheckReport(REPORT)).toEqual([
      {
        acadsem: "2026;2",
        ok: true,
        diffs: [
          {
            kind: "mdata",
            live: 1150,
            next: 1152,
            added: 3,
            removed: 1,
            changed: 12
          },
          {
            kind: "indexes",
            live: 980,
            next: 981,
            added: 2,
            removed: 1,
            changed: 5
          },
          {
            kind: "exams",
            live: 410,
            next: 410,
            added: 0,
            removed: 0,
            changed: 1
          }
        ],
        notes: ["14 slots with no scheduled day (day=0)"],
        problems: [],
        moreProblems: 0
      },
      {
        acadsem: "2026;1",
        ok: false,
        diffs: [
          {
            kind: "mdata",
            live: 1100,
            next: 900,
            added: 0,
            removed: 200,
            changed: 0
          }
        ],
        notes: [],
        problems: [
          "mdata: new total 900 is below 80% of live 1100, looks like a portal failure",
          "exams ab1234: day=0"
        ],
        moreProblems: 3
      }
    ])
  })
})

describe("getScrapeStatus", () => {
  it("classifies every run outcome and parses the open PR report", async () => {
    const runs = [
      {
        id: 101,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/101",
        event: "schedule",
        status: "in_progress",
        conclusion: null,
        run_started_at: "2026-12-16T03:00:00Z",
        updated_at: "2026-12-16T03:01:00Z"
      },
      {
        id: 102,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/102",
        event: "schedule",
        status: "completed",
        conclusion: "cancelled",
        run_started_at: "2026-12-15T03:00:00Z",
        updated_at: "2026-12-15T03:02:00Z"
      },
      {
        id: 103,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/103",
        event: "schedule",
        status: "completed",
        conclusion: "failure",
        run_started_at: "2026-12-14T03:00:00Z",
        updated_at: "2026-12-14T03:05:00Z"
      },
      {
        id: 104,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/104",
        event: "workflow_dispatch",
        status: "completed",
        conclusion: "failure",
        run_started_at: "2026-12-13T03:00:00Z",
        updated_at: "2026-12-13T03:04:00Z"
      },
      {
        id: 105,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/105",
        event: "schedule",
        status: "completed",
        conclusion: "success",
        run_started_at: "2026-12-12T03:00:00Z",
        updated_at: "2026-12-12T03:06:00Z"
      },
      {
        id: 106,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/106",
        event: "schedule",
        status: "completed",
        conclusion: "success",
        run_started_at: "2026-12-11T03:00:00Z",
        updated_at: "2026-12-11T03:03:00Z"
      }
    ]

    const jobs: Record<number, unknown> = {
      103: {
        jobs: [
          {
            steps: [
              {
                name: "Scrape, check and sync into src/data/api",
                conclusion: "failure"
              },
              { name: "Open or update pull request", conclusion: "skipped" }
            ]
          }
        ]
      },
      104: {
        jobs: [
          {
            steps: [
              {
                name: "Scrape, check and sync into src/data/api",
                conclusion: "success"
              },
              { name: "Sync into src/data/api", conclusion: "failure" }
            ]
          }
        ]
      },
      105: {
        jobs: [
          {
            steps: [
              {
                name: "Scrape, check and sync into src/data/api",
                conclusion: "success"
              },
              { name: "Open or update pull request", conclusion: "success" }
            ]
          }
        ]
      },
      106: {
        jobs: [
          {
            steps: [
              {
                name: "Scrape, check and sync into src/data/api",
                conclusion: "success"
              },
              { name: "Open or update pull request", conclusion: "skipped" }
            ]
          }
        ]
      }
    }

    const pulls = [
      {
        number: 57,
        html_url: "https://github.com/Dallas-Ng/ntu-mods/pull/57",
        title: "Data refresh: 2026;2",
        updated_at: "2026-12-16T03:20:00Z",
        body: PR_BODY
      }
    ]

    stubGithub({ runs, jobs, pulls })

    const status = await getScrapeStatus(Date.UTC(2026, 11, 16, 12, 0))

    expect(status.nextRunAt).toBe("2026-12-17T00:00:00.000Z")
    if (!Array.isArray(status.runs)) {
      throw new Error("expected runs array")
    }
    expect(status.runs.map((run) => run.outcome)).toEqual([
      "running",
      "cancelled",
      "check-failed",
      "failed",
      "changed",
      "no-change"
    ])
    expect(status.runs.map((run) => run.durationMs)).toEqual([
      null,
      120_000,
      300_000,
      240_000,
      360_000,
      180_000
    ])
    expect(status.runs.map((run) => run.failedStep)).toEqual([
      null,
      null,
      null,
      "Sync into src/data/api",
      null,
      null
    ])
    expect(status.runs[0]).toMatchObject({
      id: 101,
      url: "https://github.com/Dallas-Ng/ntu-mods/actions/runs/101",
      event: "schedule",
      startedAt: "2026-12-16T03:00:00Z"
    })
    expect(status.runs[3]).toMatchObject({ event: "workflow_dispatch" })

    expect(status.pullRequest).toEqual({
      number: 57,
      url: "https://github.com/Dallas-Ng/ntu-mods/pull/57",
      title: "Data refresh: 2026;2",
      updatedAt: "2026-12-16T03:20:00Z",
      report: parseCheckReport(REPORT)
    })
  })

  it("sends Authorization only when GITHUB_READ_TOKEN is set", async () => {
    const fetchMock = stubGithub({ runs: [], pulls: [] })
    const now = Date.UTC(2026, 11, 16, 12, 0)

    await getScrapeStatus(now)
    const anonymousCalls = startedCalls(fetchMock)
    expect(anonymousCalls.length).toBeGreaterThan(0)
    for (const [, init] of anonymousCalls) {
      const headers = init?.headers as Record<string, string>
      expect(headers.Accept).toBe("application/vnd.github+json")
      expect(headers["X-GitHub-Api-Version"]).toBe("2022-11-28")
      expect(headers["User-Agent"]).toBe("ntumods-command-center")
      expect(headers.Authorization).toBeUndefined()
    }

    fetchMock.mockClear()
    resetScrapeCacheForTests()
    env.GITHUB_READ_TOKEN = "secret-token"

    await getScrapeStatus(now)
    const authenticatedCalls = startedCalls(fetchMock)
    expect(authenticatedCalls.length).toBeGreaterThan(0)
    for (const [, init] of authenticatedCalls) {
      const headers = init?.headers as Record<string, string>
      expect(headers.Authorization).toBe("Bearer secret-token")
    }
  })

  it("reports a GitHub 403 as a runs error without throwing", async () => {
    stubGithub({
      runsError: { status: 403, body: { message: "rate limited" } },
      pulls: []
    })

    const status = await getScrapeStatus(Date.UTC(2026, 11, 16, 12, 0))

    expect(status.runs).toEqual({ error: "GitHub 403: rate limited" })
    expect(status.pullRequest).toBeNull()
    expect(status.nextRunAt).toBe("2026-12-17T00:00:00.000Z")
  })

  it("returns null when there is no open auto-refresh pull request", async () => {
    stubGithub({ runs: [], pulls: [] })

    const status = await getScrapeStatus(Date.UTC(2026, 11, 16, 12, 0))

    expect(status.pullRequest).toBeNull()
  })

  it("computes nextRunAt before and after 00:00 UTC (08:00 SGT)", async () => {
    stubGithub({ runs: [], pulls: [] })

    const before = await getScrapeStatus(Date.UTC(2026, 11, 16, 23, 30))
    expect(before.nextRunAt).toBe("2026-12-17T00:00:00.000Z")

    resetScrapeCacheForTests()
    const after = await getScrapeStatus(Date.UTC(2026, 11, 17, 0, 30))
    expect(after.nextRunAt).toBe("2026-12-18T00:00:00.000Z")
  })

  it("memoises the whole result for 60 seconds", async () => {
    const fetchMock = stubGithub({ runs: [], pulls: [] })
    const now = Date.UTC(2026, 11, 16, 12, 0)

    const first = await getScrapeStatus(now)
    const callsAfterFirst = fetchMock.mock.calls.length
    expect(callsAfterFirst).toBeGreaterThan(0)

    const second = await getScrapeStatus(now + 30_000)
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirst)
    expect(second).toEqual(first)

    await getScrapeStatus(now + 60_000)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst)
  })
})

"use client"

import type {
  CheckReportSemester,
  ScrapeStatus
} from "@/lib/server/admin/scrapes"
import type { CommandCenterStats } from "@/lib/server/admin/stats"

import { useState } from "react"

import { cn } from "@/lib/utils"
import {
  ntuVacancyPageOpen,
  VACANCY_INTERVAL_MINUTES,
  vacancyMode
} from "@/lib/vacancy/schedule"

import Header, { SectionHeading } from "@/components/header"
import { ROW_CLASS } from "@/components/mods/mods-info-table"
import InfoTip from "@/components/timetable/info-tip"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { InlineCode } from "@/components/ui/inline-code"
import {
  ExternalLinkIcon,
  TextLink,
  textLinkVariants
} from "@/components/ui/text-link"

/** Rows shown before "Show all". */
const COLLAPSED_RUNS = 5
const COLLAPSED_ARTICLES = 5
const COLLAPSED_NOTES = 3
const COLLAPSED_PROBLEMS = 5

function useCollapsed<T>(items: T[], limit: number) {
  const [expanded, setExpanded] = useState(false)
  const hasMore = items.length > limit
  return {
    visible: expanded || !hasMore ? items : items.slice(0, limit),
    hidden: expanded || !hasMore ? 0 : items.length - limit,
    expanded,
    hasMore,
    toggle: () => setExpanded((value) => !value)
  }
}

const ShowAllToggle = ({
  expanded,
  label,
  onToggle
}: {
  expanded: boolean
  label: string
  onToggle: () => void
}) => (
  <button
    type="button"
    className={cn(textLinkVariants({ variant: "action" }), "text-sm")}
    onClick={onToggle}>
    {expanded ? "Show fewer" : label}
  </button>
)

const SG_LOCALE = "en-SG"
const SG_TIME_ZONE = "Asia/Singapore"

const SG_DATE_TIME = new Intl.DateTimeFormat(SG_LOCALE, {
  timeZone: SG_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit"
})

const SG_DATE = new Intl.DateTimeFormat(SG_LOCALE, {
  timeZone: SG_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric"
})

/** One formatter for every timestamp; date-only strings are Singapore dates. */
function formatSg(value: string | number, dateOnly = false): string {
  const date =
    typeof value === "string" && dateOnly
      ? new Date(`${value}T00:00:00+08:00`)
      : new Date(value)
  if (Number.isNaN(date.getTime())) return "Unknown"
  return (dateOnly ? SG_DATE : SG_DATE_TIME).format(date)
}

function relativeTime(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.floor(hours / 24)
  return `${days} ${days === 1 ? "day" : "days"} ago`
}

function latestTimestamp(values: (string | null)[]): number | null {
  let latest: number | null = null
  for (const value of values) {
    if (!value) continue
    const time = Date.parse(value)
    if (Number.isNaN(time)) continue
    if (latest === null || time > latest) latest = time
  }
  return latest
}

const StatTile = ({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}) => (
  <div className={cn(cardVariants(), "space-y-1 p-4")}>
    <p className="text-muted-foreground text-xs">{label}</p>
    <div className="text-sm font-semibold break-words tabular-nums">
      {children}
    </div>
  </div>
)

const SectionError = ({ message }: { message: string }) => (
  <Alert variant="warning">
    <AlertDescription>{message}</AlertDescription>
  </Alert>
)

const OUTCOME_LABELS: Record<string, { label: string; className: string }> = {
  changed: { label: "Data changed", className: "text-success" },
  "no-change": { label: "No change", className: "text-muted-foreground" },
  "check-failed": { label: "Check failed", className: "text-destructive" },
  failed: { label: "Failed", className: "text-destructive" },
  running: { label: "Running", className: "text-warning" },
  cancelled: { label: "Cancelled", className: "text-muted-foreground" }
}

const ResultLabel = ({
  outcome,
  failedStep
}: {
  outcome: string
  failedStep: string | null
}) => {
  const entry = OUTCOME_LABELS[outcome] ?? {
    label: outcome,
    className: "text-muted-foreground"
  }
  return (
    <span className={entry.className}>
      {entry.label}
      {outcome === "failed" && failedStep ? ` at ${failedStep}` : ""}
    </span>
  )
}

function formatDuration(durationMs: number | null): string {
  if (durationMs === null) return "Running"
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000))
  if (totalSeconds < 60) return `${totalSeconds} s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) {
    return seconds > 0 ? `${minutes} min ${seconds} s` : `${minutes} min`
  }
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes > 0
    ? `${hours} hr ${remainingMinutes} min`
    : `${hours} hr`
}

function triggerLabel(event: string): string {
  if (event === "schedule") return "Scheduled"
  if (event === "workflow_dispatch") return "Manual"
  return event
}

function datasetLabel(kind: string): string {
  if (kind === "mdata") return "Modules"
  if (kind === "indexes") return "Indexes"
  if (kind === "exams") return "Exams"
  return kind
}

const CheckReportSemesterCard = ({
  semester
}: {
  semester: CheckReportSemester
}) => {
  const notes = useCollapsed(semester.notes, COLLAPSED_NOTES)
  const problems = useCollapsed(semester.problems, COLLAPSED_PROBLEMS)
  const problemCount = semester.problems.length + semester.moreProblems
  return (
    <div className="min-w-0 space-y-3">
      <p
        className={cn(
          "text-sm font-semibold",
          semester.ok ? "text-success" : "text-destructive"
        )}>
        {semester.acadsem} · {semester.ok ? "OK" : `${problemCount} problems`}
      </p>
      {semester.diffs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="data-table w-full whitespace-nowrap tabular-nums">
            <thead>
              <tr>
                <th scope="col">Dataset</th>
                <th scope="col">Live</th>
                <th scope="col">New</th>
                <th scope="col">Added</th>
                <th scope="col">Removed</th>
                <th scope="col">Changed</th>
              </tr>
            </thead>
            <tbody>
              {semester.diffs.map((diff) => (
                <tr key={diff.kind}>
                  <td>{datasetLabel(diff.kind)}</td>
                  <td>{diff.live.toLocaleString("en-SG")}</td>
                  <td>{diff.next.toLocaleString("en-SG")}</td>
                  <td>{diff.added.toLocaleString("en-SG")}</td>
                  <td>{diff.removed.toLocaleString("en-SG")}</td>
                  <td>{diff.changed.toLocaleString("en-SG")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {semester.notes.length > 0 && (
        <>
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
            {notes.visible.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
          {notes.hasMore && (
            <ShowAllToggle
              expanded={notes.expanded}
              label={`Show all ${semester.notes.length} notes`}
              onToggle={notes.toggle}
            />
          )}
        </>
      )}
      {semester.problems.length > 0 && (
        <>
          <ul className="text-destructive list-disc space-y-1 pl-5 text-sm">
            {problems.visible.map((problem, index) => (
              <li key={index}>{problem}</li>
            ))}
          </ul>
          {problems.hasMore && (
            <ShowAllToggle
              expanded={problems.expanded}
              label={`Show all ${semester.problems.length} problems`}
              onToggle={problems.toggle}
            />
          )}
        </>
      )}
      {semester.moreProblems > 0 &&
        (problems.expanded || !problems.hasMore) && (
          <p className="text-destructive text-sm">
            and {semester.moreProblems} more
          </p>
        )}
    </div>
  )
}

interface Props {
  stats: CommandCenterStats
  scrapes: ScrapeStatus
  now: number
}

const CommandCenter = ({ stats, scrapes, now }: Props) => {
  const {
    build,
    dataVersion,
    drift,
    semesters,
    switches,
    tables,
    topArticles,
    vacancy
  } = stats

  const { pullRequest } = scrapes
  const runsError = "error" in scrapes.runs ? scrapes.runs.error : null
  const newestRun = "error" in scrapes.runs ? null : (scrapes.runs[0] ?? null)
  const runRows = "error" in scrapes.runs ? [] : scrapes.runs
  const recentRuns = useCollapsed(runRows, COLLAPSED_RUNS)
  const articleRows = "error" in topArticles ? [] : topArticles
  const topArticleRows = useCollapsed(articleRows, COLLAPSED_ARTICLES)
  const openPr =
    scrapes.pullRequest && !("error" in scrapes.pullRequest)
      ? scrapes.pullRequest
      : null

  const lastLoad =
    "error" in semesters
      ? "Unavailable"
      : (() => {
          const at = latestTimestamp(
            semesters.map((semester) => semester.coursesLoadedAt)
          )
          return at === null ? "No load recorded" : formatSg(at)
        })()

  const mode = build
    ? vacancyMode(now, `${build.year}_${build.semester}`)
    : null
  const paused = mode === "off"
  const stale =
    "error" in vacancy ||
    vacancy.latestAt === null ||
    mode === null ||
    mode === "off"
      ? false
      : ntuVacancyPageOpen(now) &&
        now - vacancy.latestAt > 2 * VACANCY_INTERVAL_MINUTES[mode] * 60_000

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <Header
          title="Command center"
          subtitle={
            <>
              Generated{" "}
              <time dateTime={stats.generatedAt}>
                {formatSg(stats.generatedAt)}
              </time>
            </>
          }
        />
        <form method="post" action="/api/admin/logout">
          <Button type="submit" variant="outline">
            Sign out
          </Button>
        </form>
      </div>

      <div className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
        <section className="min-w-0 space-y-6 lg:col-span-2">
          <div className="space-y-4">
            <SectionHeading className="flex items-center">
              Scrapers
              <InfoTip title="Scrapers">
                The daily scrape runs on GitHub Actions at 8am Singapore time.
                It checks NTU&apos;s data against what is live and opens a pull
                request when something changed; merging that pull request
                publishes it to D1 automatically. Runs you start on your own
                machine only show up here once loaded into D1.
              </InfoTip>
            </SectionHeading>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatTile label="Last run">
                {newestRun ? (
                  <div className="space-y-0.5">
                    <p>{relativeTime(Date.parse(newestRun.startedAt), now)}</p>
                    <p className="text-muted-foreground text-xs font-normal">
                      {formatSg(newestRun.startedAt)}
                    </p>
                  </div>
                ) : runsError ? (
                  "Unavailable"
                ) : (
                  "No runs yet"
                )}
              </StatTile>
              <StatTile label="Last result">
                {newestRun ? (
                  <ResultLabel
                    outcome={newestRun.outcome}
                    failedStep={newestRun.failedStep}
                  />
                ) : runsError ? (
                  "Unavailable"
                ) : (
                  "No runs yet"
                )}
              </StatTile>
              <StatTile label="Next run">
                {formatSg(scrapes.nextRunAt)}
              </StatTile>
              <StatTile label="Refresh pull request">
                {!pullRequest ? (
                  "None open"
                ) : "error" in pullRequest ? (
                  <SectionError message={pullRequest.error} />
                ) : (
                  <TextLink
                    href={pullRequest.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1">
                    #{pullRequest.number}
                    <ExternalLinkIcon className="size-3 text-current" />
                  </TextLink>
                )}
              </StatTile>
            </div>
          </div>

          <div className="space-y-4">
            <SectionHeading as="h3" className="flex items-center">
              Recent runs
              <InfoTip title="Recent runs">
                The last 10 runs of the data refresh workflow. Check failed
                means the scraper&apos;s safety check refused the data, so
                nothing was published.
              </InfoTip>
            </SectionHeading>
            {"error" in scrapes.runs ? (
              <SectionError message={scrapes.runs.error} />
            ) : scrapes.runs.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No runs yet. The first scheduled run is at{" "}
                {formatSg(scrapes.nextRunAt)}.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="data-table w-full whitespace-nowrap tabular-nums">
                    <thead>
                      <tr>
                        <th scope="col">Started</th>
                        <th scope="col">Duration</th>
                        <th scope="col">Trigger</th>
                        <th scope="col">Result</th>
                        <th scope="col">Run</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentRuns.visible.map((run) => (
                        <tr key={run.id}>
                          <td>{formatSg(run.startedAt)}</td>
                          <td>{formatDuration(run.durationMs)}</td>
                          <td>{triggerLabel(run.event)}</td>
                          <td>
                            <ResultLabel
                              outcome={run.outcome}
                              failedStep={run.failedStep}
                            />
                          </td>
                          <td>
                            <TextLink
                              href={run.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1">
                              View
                              <ExternalLinkIcon className="size-3 text-current" />
                            </TextLink>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {recentRuns.hasMore && (
                  <ShowAllToggle
                    expanded={recentRuns.expanded}
                    label={`Show all ${runRows.length} runs`}
                    onToggle={recentRuns.toggle}
                  />
                )}
              </>
            )}
          </div>
        </section>

        {openPr && openPr.report.length > 0 && (
          <section className="min-w-0 space-y-6 lg:col-span-2">
            <div className="space-y-4">
              <SectionHeading className="flex items-center">
                Latest check report
                <InfoTip title="Latest check report">
                  What the scraper found in the open refresh pull request,
                  compared with the live data. Added, removed and changed are
                  counts of courses, indexes or exams.
                </InfoTip>
              </SectionHeading>
              <div className="grid gap-6 xl:grid-cols-2">
                {openPr.report.map((semester) => (
                  <CheckReportSemesterCard
                    key={semester.acadsem}
                    semester={semester}
                  />
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="min-w-0 space-y-6">
          <div className="space-y-4">
            <SectionHeading className="flex items-center">
              Data freshness
              <InfoTip title="Data freshness">
                When the course data last changed. Latest semester and last data
                update come from the deployed build. D1 last load is when the
                scraper last wrote to the database.
              </InfoTip>
            </SectionHeading>
            <dl className="divide-border divide-y text-sm">
              <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                <dt className="text-muted-foreground">Latest semester</dt>
                <dd className="font-medium tabular-nums">
                  {build
                    ? `${build.year} Semester ${build.semester}`
                    : "Unavailable"}
                </dd>
              </div>
              <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                <dt className="text-muted-foreground">Last data update</dt>
                <dd className="font-medium tabular-nums">
                  {build
                    ? build.updated
                      ? formatSg(build.updated, true)
                      : "Unknown"
                    : "Unavailable"}
                </dd>
              </div>
              <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                <dt className="text-muted-foreground">Data version</dt>
                <dd className="font-medium tabular-nums">
                  {dataVersion ? dataVersion.slice(0, 12) : "Not deployed"}
                </dd>
              </div>
              <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                <dt className="text-muted-foreground">D1 last load</dt>
                <dd className="font-medium tabular-nums">{lastLoad}</dd>
              </div>
            </dl>
          </div>

          <div className="space-y-4">
            <SectionHeading as="h3" className="flex items-center">
              Build drift
              <InfoTip title="Build drift">
                Compares the module and index counts the site was built from
                with what D1 holds now. A difference means the deployed pages
                and D1 disagree, usually a load without a deploy or a deploy
                without a load.
              </InfoTip>
            </SectionHeading>
            {drift.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No build data to compare.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table w-full whitespace-nowrap tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">Dataset</th>
                      <th scope="col">Build</th>
                      <th scope="col">Live</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drift.map((row) => {
                      const matches = row.build === row.live
                      return (
                        <tr key={row.label}>
                          <td>{row.label}</td>
                          <td>{row.build.toLocaleString("en-SG")}</td>
                          <td>{row.live.toLocaleString("en-SG")}</td>
                          <td
                            className={
                              matches ? "text-success" : "text-destructive"
                            }>
                            {matches ? "Match" : "Differs"}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <div className="min-w-0 space-y-10">
          <section className="min-w-0 space-y-6">
            <div className="space-y-4">
              <SectionHeading className="flex items-center">
                Vacancy sweep
                <InfoTip title="Vacancy sweep">
                  A scheduled job that reads NTU&apos;s public vacancy page
                  between 9am and 10pm, every 10 minutes during registration and
                  hourly during term, and stores index vacancies in D1. The
                  breaker pauses it after repeated failures; the lease shows a
                  run in progress.
                </InfoTip>
              </SectionHeading>
              {"error" in vacancy ? (
                <SectionError message={vacancy.error} />
              ) : (
                <dl className="divide-border divide-y text-sm">
                  <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                    <dt className="text-muted-foreground">Last reading</dt>
                    <dd className="font-medium tabular-nums">
                      {vacancy.latestAt === null ? (
                        <div className="space-y-0.5">
                          <p>No reading yet</p>
                          {paused && (
                            <p className="text-muted-foreground text-xs font-normal">
                              Paused outside registration and term
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <p className={cn(stale && "text-warning")}>
                            {relativeTime(vacancy.latestAt, now)}
                            {stale ? " (stale)" : ""}
                          </p>
                          <p className="text-muted-foreground text-xs font-normal">
                            {paused
                              ? "Paused outside registration and term"
                              : formatSg(vacancy.latestAt)}
                          </p>
                        </div>
                      )}
                    </dd>
                  </div>
                  <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                    <dt className="text-muted-foreground">Courses tracked</dt>
                    <dd className="font-medium tabular-nums">
                      {vacancy.coursesTracked.toLocaleString("en-SG")}
                    </dd>
                  </div>
                  <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                    <dt className="text-muted-foreground">History rows</dt>
                    <dd className="font-medium tabular-nums">
                      {vacancy.historyRows.toLocaleString("en-SG")}
                    </dd>
                  </div>
                  <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                    <dt className="text-muted-foreground">Breaker</dt>
                    <dd className="font-medium tabular-nums">
                      {vacancy.breaker === null ? (
                        "Closed"
                      ) : (
                        <InlineCode className="break-all">
                          {vacancy.breaker}
                        </InlineCode>
                      )}
                    </dd>
                  </div>
                  <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                    <dt className="text-muted-foreground">Lease</dt>
                    <dd className="font-medium tabular-nums">
                      {vacancy.leaseHeld ? "Running" : "Idle"}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </section>

          <section className="min-w-0 space-y-6">
            <div className="space-y-4">
              <SectionHeading className="flex items-center">
                Kill switches
                <InfoTip title="Kill switches">
                  Worker secrets that turn a feature off without a deploy.
                  MCP_DISABLED makes /mcp answer 503; VACANCY_SWEEP_DISABLED
                  stops the vacancy sweep.
                </InfoTip>
              </SectionHeading>
              <dl className="divide-border divide-y text-sm">
                <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                  <dt className="text-muted-foreground">MCP server</dt>
                  <dd
                    className={cn(
                      "font-medium tabular-nums",
                      switches.mcpDisabled && "text-destructive"
                    )}>
                    {switches.mcpDisabled ? "Off" : "On"}
                  </dd>
                </div>
                <div className={cn(ROW_CLASS, "py-2.5 first:pt-0")}>
                  <dt className="text-muted-foreground">Vacancy sweep</dt>
                  <dd
                    className={cn(
                      "font-medium tabular-nums",
                      switches.vacancySweepDisabled && "text-destructive"
                    )}>
                    {switches.vacancySweepDisabled ? "Off" : "On"}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </div>

        <section className="min-w-0 space-y-6 lg:col-span-2">
          <div className="space-y-4">
            <SectionHeading className="flex items-center">
              Semesters in D1
              <InfoTip title="Semesters in D1">
                The six newest semesters in the database, with row counts and
                when the scraper last loaded each one.
              </InfoTip>
            </SectionHeading>
            {"error" in semesters ? (
              <SectionError message={semesters.error} />
            ) : semesters.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No semesters in D1 yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table w-full whitespace-nowrap tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">Name</th>
                      <th scope="col">Offerings</th>
                      <th scope="col">Indexes</th>
                      <th scope="col">Exams</th>
                      <th scope="col">Courses loaded</th>
                      <th scope="col">Exams loaded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {semesters.map((semester) => (
                      <tr key={semester.sem}>
                        <td>{semester.name}</td>
                        <td>{semester.offerings.toLocaleString("en-SG")}</td>
                        <td>{semester.indexes.toLocaleString("en-SG")}</td>
                        <td>{semester.exams.toLocaleString("en-SG")}</td>
                        <td>
                          {semester.coursesLoadedAt
                            ? formatSg(semester.coursesLoadedAt)
                            : "Not loaded"}
                        </td>
                        <td>
                          {semester.examsLoadedAt
                            ? formatSg(semester.examsLoadedAt)
                            : "Not loaded"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="min-w-0 space-y-6">
          <div className="space-y-4">
            <SectionHeading className="flex items-center">
              Table sizes
              <InfoTip title="Table sizes">
                Rows in each D1 table. Course tables change with data refreshes.
                Article views, walks and vacancy tables grow as people use the
                site.
              </InfoTip>
            </SectionHeading>
            {"error" in tables ? (
              <SectionError message={tables.error} />
            ) : (
              <dl className="grid text-sm sm:grid-cols-2 sm:gap-x-8">
                {tables.map((table) => (
                  <div
                    key={table.name}
                    className={cn(
                      ROW_CLASS,
                      // Row-major grid: the top row of each column starts flush
                      // and has no divider, so both columns line up.
                      "border-border border-t py-2.5 first:border-t-0 first:pt-0 sm:nth-2:border-t-0 sm:nth-2:pt-0"
                    )}>
                    <dt className="text-muted-foreground">{table.name}</dt>
                    <dd className="font-medium tabular-nums">
                      {table.rows.toLocaleString("en-SG")}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>

        <section className="min-w-0 space-y-6">
          <div className="space-y-4">
            <SectionHeading className="flex items-center">
              Top articles
              <InfoTip title="Top articles">
                Unique browsers that viewed each article, counted in D1.
              </InfoTip>
            </SectionHeading>
            {"error" in topArticles ? (
              <SectionError message={topArticles.error} />
            ) : topArticles.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No article views recorded yet.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="data-table w-full whitespace-nowrap tabular-nums">
                    <thead>
                      <tr>
                        <th scope="col">Slug</th>
                        <th scope="col">Views</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topArticleRows.visible.map((article) => (
                        <tr key={article.slug}>
                          <td>
                            <TextLink href={`/articles/${article.slug}`}>
                              {article.slug}
                            </TextLink>
                          </td>
                          <td>{article.views.toLocaleString("en-SG")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {topArticleRows.hasMore && (
                  <ShowAllToggle
                    expanded={topArticleRows.expanded}
                    label={`Show all ${articleRows.length} articles`}
                    onToggle={topArticleRows.toggle}
                  />
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

export default CommandCenter

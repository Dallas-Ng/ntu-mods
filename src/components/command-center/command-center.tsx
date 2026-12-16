"use client"

import type { CommandCenterStats } from "@/lib/server/admin/stats"

import { cn } from "@/lib/utils"
import {
  ntuVacancyPageOpen,
  VACANCY_INTERVAL_MINUTES,
  vacancyMode
} from "@/lib/vacancy/schedule"

import Header, { SectionHeading } from "@/components/header"
import InfoTip from "@/components/timetable/info-tip"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { InlineCode } from "@/components/ui/inline-code"
import { TextLink } from "@/components/ui/text-link"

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

interface Props {
  stats: CommandCenterStats
  now: number
}

const CommandCenter = ({ stats, now }: Props) => {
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

      <section className="space-y-4">
        <SectionHeading className="flex items-center">
          Data freshness
          <InfoTip title="Data freshness">
            When the course data last changed. Latest semester and last data
            update come from the deployed build. D1 last load is when the
            scraper last wrote to the database.
          </InfoTip>
        </SectionHeading>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Latest semester">
            {build ? `${build.year} Semester ${build.semester}` : "Unavailable"}
          </StatTile>
          <StatTile label="Last data update">
            {build
              ? build.updated
                ? formatSg(build.updated, true)
                : "Unknown"
              : "Unavailable"}
          </StatTile>
          <StatTile label="Data version">
            {dataVersion ? dataVersion.slice(0, 12) : "Not deployed"}
          </StatTile>
          <StatTile label="D1 last load">{lastLoad}</StatTile>
        </div>

        <SectionHeading as="h3" className="flex items-center">
          Build drift
          <InfoTip title="Build drift">
            Compares the module and index counts the site was built from with
            what D1 holds now. A difference means the deployed pages and D1
            disagree, usually a load without a deploy or a deploy without a
            load.
          </InfoTip>
        </SectionHeading>
        {drift.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No build data to compare.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full tabular-nums">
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
      </section>

      <section className="space-y-4">
        <SectionHeading className="flex items-center">
          Semesters in D1
          <InfoTip title="Semesters in D1">
            The six newest semesters in the database, with row counts and when
            the scraper last loaded each one.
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
            <table className="data-table w-full tabular-nums">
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
      </section>

      <section className="space-y-4">
        <SectionHeading className="flex items-center">
          Table sizes
          <InfoTip title="Table sizes">
            Rows in each D1 table. Course tables change with data refreshes.
            Article views, walks and vacancy tables grow as people use the site.
          </InfoTip>
        </SectionHeading>
        {"error" in tables ? (
          <SectionError message={tables.error} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table w-full tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Table</th>
                  <th scope="col">Rows</th>
                </tr>
              </thead>
              <tbody>
                {tables.map((table) => (
                  <tr key={table.name}>
                    <td>{table.name}</td>
                    <td>{table.rows.toLocaleString("en-SG")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <SectionHeading className="flex items-center">
          Vacancy sweep
          <InfoTip title="Vacancy sweep">
            A scheduled job that reads NTU&apos;s public vacancy page between
            9am and 10pm, every 10 minutes during registration and hourly during
            term, and stores index vacancies in D1. The breaker pauses it after
            repeated failures; the lease shows a run in progress.
          </InfoTip>
        </SectionHeading>
        {"error" in vacancy ? (
          <SectionError message={vacancy.error} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile label="Last reading">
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
            </StatTile>
            <StatTile label="Courses tracked">
              {vacancy.coursesTracked.toLocaleString("en-SG")}
            </StatTile>
            <StatTile label="History rows">
              {vacancy.historyRows.toLocaleString("en-SG")}
            </StatTile>
            <StatTile label="Breaker">
              {vacancy.breaker === null ? (
                "Closed"
              ) : (
                <InlineCode className="break-all">{vacancy.breaker}</InlineCode>
              )}
            </StatTile>
            <StatTile label="Lease">
              {vacancy.leaseHeld ? "Running" : "Idle"}
            </StatTile>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <SectionHeading className="flex items-center">
          Kill switches
          <InfoTip title="Kill switches">
            Worker secrets that turn a feature off without a deploy.
            MCP_DISABLED makes /mcp answer 503; VACANCY_SWEEP_DISABLED stops the
            vacancy sweep.
          </InfoTip>
        </SectionHeading>
        <div className="grid gap-4 sm:grid-cols-2">
          <StatTile label="MCP server">
            {switches.mcpDisabled ? "Off" : "On"}
          </StatTile>
          <StatTile label="Vacancy sweep">
            {switches.vacancySweepDisabled ? "Off" : "On"}
          </StatTile>
        </div>
      </section>

      <section className="space-y-4">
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
          <div className="overflow-x-auto">
            <table className="data-table w-full tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Slug</th>
                  <th scope="col">Views</th>
                </tr>
              </thead>
              <tbody>
                {topArticles.map((article) => (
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
        )}
      </section>
    </div>
  )
}

export default CommandCenter

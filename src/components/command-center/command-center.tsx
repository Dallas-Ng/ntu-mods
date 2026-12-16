import type { CommandCenterStats } from "@/lib/server/admin/stats"
import { cn } from "@/lib/utils"

import Header, { SectionHeading } from "@/components/header"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { cardVariants } from "@/components/ui/card"
import { InlineCode } from "@/components/ui/inline-code"
import { TextLink } from "@/components/ui/text-link"

const STALE_AFTER_MS = 15 * 60 * 1000

const SG_DATE_TIME = new Intl.DateTimeFormat("en-SG", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit"
})

function formatSgDateTime(value: string | number): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return typeof value === "string" ? value : "Unknown"
  }
  return SG_DATE_TIME.format(date)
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
    <div className="text-base font-semibold break-words tabular-nums">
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
          return at === null ? "No load recorded" : formatSgDateTime(at)
        })()

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <Header
          title="Command center"
          subtitle={
            <>
              Generated{" "}
              <time dateTime={stats.generatedAt}>
                {formatSgDateTime(stats.generatedAt)}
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
        <SectionHeading>Data freshness</SectionHeading>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Latest semester">
            {build ? `${build.year} Semester ${build.semester}` : "Unavailable"}
          </StatTile>
          <StatTile label="Last data update">
            {build ? (build.updated ?? "Unknown") : "Unavailable"}
          </StatTile>
          <StatTile label="Data version">
            {dataVersion ? dataVersion.slice(0, 12) : "Not deployed"}
          </StatTile>
          <StatTile label="D1 last load">{lastLoad}</StatTile>
        </div>

        <SectionHeading as="h3">Build drift</SectionHeading>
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
        <SectionHeading>Semesters in D1</SectionHeading>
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
                        ? formatSgDateTime(semester.coursesLoadedAt)
                        : "Not loaded"}
                    </td>
                    <td>
                      {semester.examsLoadedAt
                        ? formatSgDateTime(semester.examsLoadedAt)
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
        <SectionHeading>Table sizes</SectionHeading>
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
                    <td>
                      <InlineCode>{table.name}</InlineCode>
                    </td>
                    <td>{table.rows.toLocaleString("en-SG")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <SectionHeading>Vacancy sweep</SectionHeading>
        {"error" in vacancy ? (
          <SectionError message={vacancy.error} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile label="Last reading">
              {vacancy.latestAt === null ? (
                "No reading yet"
              ) : (
                <div className="space-y-0.5">
                  <p
                    className={cn(
                      now - vacancy.latestAt > STALE_AFTER_MS && "text-warning"
                    )}>
                    {relativeTime(vacancy.latestAt, now)}
                    {now - vacancy.latestAt > STALE_AFTER_MS ? " (stale)" : ""}
                  </p>
                  <p className="text-muted-foreground text-xs font-normal">
                    {formatSgDateTime(vacancy.latestAt)}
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
        <SectionHeading>Kill switches</SectionHeading>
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
        <SectionHeading>Top articles</SectionHeading>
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

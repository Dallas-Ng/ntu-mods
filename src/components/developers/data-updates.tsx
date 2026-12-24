import { formatUpdatedDate } from "@/lib/freshness"
import { getDataUpdates, plainText } from "@/lib/server/data-updates"
import { statusListClass } from "@/components/nav/status-card"
import { TextLink } from "@/components/ui/text-link"

/**
 * The latest days the data changed, for /developers/freshness: one row a day,
 * its date linking to that day in the changelog. Rendered on the server only.
 * It reads the changelog itself because the entries hold JSX, which cannot be
 * passed in as a prop from an .astro page.
 */
const DataUpdates = ({ limit = 3 }: { limit?: number }) => {
  const updates = getDataUpdates()
  const days = [...new Set(updates.map(({ date }) => date))].slice(0, limit)

  return (
    <>
      <dl className={statusListClass}>
        {days.map((date) => {
          const ofDay = updates.filter((update) => update.date === date)
          return (
            <div
              key={date}
              className="flex flex-col gap-x-4 gap-y-1 px-3 py-2.5 text-sm sm:flex-row">
              <dt className="shrink-0 sm:w-24">
                <TextLink
                  href={ofDay[0].href}
                  variant="subtle"
                  className="text-muted-foreground tabular-nums">
                  {formatUpdatedDate(date)}
                </TextLink>
              </dt>
              <dd className="min-w-0 space-y-1">
                {ofDay
                  .flatMap(({ items }) => items)
                  .map((item, i) => (
                    <p key={i}>{plainText(item.content)}</p>
                  ))}
              </dd>
            </div>
          )
        })}
      </dl>
      <p>
        <TextLink href="/changelog" variant="action" arrow>
          See the changelog
        </TextLink>
      </p>
    </>
  )
}

export default DataUpdates

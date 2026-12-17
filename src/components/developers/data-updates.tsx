import { isValidElement, type ReactNode } from "react"

import { formatUpdatedDate } from "@/lib/freshness"
import { getDataUpdates } from "@/lib/server/data-updates"
import { TextLink } from "@/components/ui/text-link"

/**
 * The text of a changelog entry without its markup: links and emphasis become
 * their words, so the summary reads as plain text.
 */
const plainText = (node: ReactNode): string => {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(plainText).join("")
  if (isValidElement<{ children?: ReactNode }>(node))
    return plainText(node.props.children)
  return ""
}

/**
 * The latest data refreshes from the changelog, for /developers/freshness: a
 * date, the release title linking to its changelog entry, and the first two
 * lines of what changed. Rendered on the server only. It reads the changelog
 * itself because the entries hold JSX, which cannot be passed in as a prop from
 * an .astro page.
 */
const DataUpdates = ({ limit = 5 }: { limit?: number }) => (
  <>
    <ol className="list-none space-y-4 pl-0">
      {getDataUpdates()
        .slice(0, limit)
        .map((update) => (
          <li key={update.slug} className="space-y-0.5">
            <time
              dateTime={update.date}
              className="text-muted-foreground block text-xs tabular-nums">
              {formatUpdatedDate(update.date)}
            </time>
            <TextLink
              href={`/changelog#${update.slug}`}
              variant="subtle"
              className="text-foreground block font-medium no-underline">
              {update.title}
            </TextLink>
            <p className="text-muted-foreground line-clamp-2">
              {update.items.map((item) => plainText(item.content)).join(" ")}
            </p>
          </li>
        ))}
    </ol>
    <p>
      <TextLink href="/changelog?filter=data" variant="action" arrow>
        See every data update
      </TextLink>
    </p>
  </>
)

export default DataUpdates

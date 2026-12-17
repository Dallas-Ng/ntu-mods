"use client"

import { useUpdatedLabel } from "@/components/nav/data-status"
import { formatUpdatedDate } from "@/lib/freshness"

/**
 * The navbar's live "Updated today/yesterday/N days ago" label for a YYYY-MM-DD
 * date. Server and first client render show the static date inside a <time>
 * element, then the relative label replaces it after mount.
 */
export const UpdatedRelative = ({
  isoDate,
  parenthesized = false
}: {
  isoDate: string
  parenthesized?: boolean
}) => {
  const label = useUpdatedLabel(isoDate)
  const text = label ?? formatUpdatedDate(isoDate)
  return <time dateTime={isoDate}>{parenthesized ? ` (${text})` : text}</time>
}

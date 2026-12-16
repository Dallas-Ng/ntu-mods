"use client"

import { useUpdatedLabel } from "@/components/nav/data-status"

/**
 * The navbar's live "Updated today/yesterday/N days ago" label for a YYYY-MM-DD
 * date. Empty until mounted, so the server render and first client render
 * match.
 */
export const UpdatedRelative = ({
  isoDate,
  parenthesized = false
}: {
  isoDate: string
  parenthesized?: boolean
}) => {
  const label = useUpdatedLabel(isoDate)
  if (!label) return null
  return <>{parenthesized ? ` (${label})` : label}</>
}

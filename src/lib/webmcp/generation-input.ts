// Checks generation preferences sent by an agent. Shared by the browser tools
// and /mcp.

import { GENERATION_LIST_LIMITS } from "@/lib/mcp/limits"
import { hhmmToMinutes } from "@/lib/parse-time"

import { ToolError } from "./core"

export const isValidHhmm = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= 2359 &&
  (value as number) % 100 < 60

export function sanitiseGenerationConfig(
  input: unknown
): Partial<GenerationConfig> {
  if (!input || typeof input !== "object") return {}
  const c = input as Record<string, unknown>
  const out: Partial<GenerationConfig> = {}
  const timeWindow = (w: unknown) => {
    const o = w as { day?: number; startTime?: number; endTime?: number }
    if (
      !Number.isInteger(o?.day) ||
      !isValidHhmm(o?.startTime) ||
      !isValidHhmm(o?.endTime) ||
      hhmmToMinutes(o.endTime) <= hhmmToMinutes(o.startTime)
    ) {
      throw new ToolError(
        "Each time window needs day, startTime and a later endTime."
      )
    }
    return { day: o.day!, startTime: o.startTime, endTime: o.endTime }
  }
  for (const key of ["dayStartTime", "dayEndTime"] as const) {
    if (c[key] === undefined) continue
    if (!isValidHhmm(c[key]))
      throw new ToolError(`${key} must be an HHMM time.`)
    out[key] = c[key] as number
  }
  for (const key of [
    "maxConsecutiveSlots",
    "minGapBetweenClasses",
    "maxDailyHours"
  ] as const) {
    if (c[key] === undefined) continue
    if (typeof c[key] !== "number" || (c[key] as number) < 0) {
      throw new ToolError(`${key} must be a non-negative number.`)
    }
    out[key] = c[key] as number
  }
  if (c.loadPreference !== undefined) {
    if (c.loadPreference !== "compact" && c.loadPreference !== "spread") {
      throw new ToolError('loadPreference must be "compact" or "spread".')
    }
    out.loadPreference = c.loadPreference
  }
  if (c.preferredDayOrder !== undefined) {
    if (
      !["front-load", "back-load", "none"].includes(
        c.preferredDayOrder as string
      )
    ) {
      throw new ToolError(
        "preferredDayOrder must be front-load, back-load or none."
      )
    }
    out.preferredDayOrder =
      c.preferredDayOrder as GenerationConfig["preferredDayOrder"]
  }
  for (const [key, max] of Object.entries(GENERATION_LIST_LIMITS)) {
    const list = c[key]
    if (Array.isArray(list) && list.length > max)
      throw new ToolError(`${key} takes at most ${max} entries.`)
  }
  if (Array.isArray(c.lunchBreaks))
    out.lunchBreaks = c.lunchBreaks.map(timeWindow)
  if (Array.isArray(c.blacklistedTimeslots))
    out.blacklistedTimeslots = c.blacklistedTimeslots.map(timeWindow)
  if (Array.isArray(c.preferredFreeDays)) {
    out.preferredFreeDays = c.preferredFreeDays.filter(
      (d): d is number => Number.isInteger(d) && d >= 1 && d <= 5
    )
  }
  if (Array.isArray(c.skippableTypes)) {
    out.skippableTypes = c.skippableTypes.filter((t): t is IndexType =>
      ["LEC", "TUT", "LAB", "SEM", "DES", "PRJ"].includes(t as string)
    )
  }
  if (Array.isArray(c.avoidBackToBackTypes)) {
    out.avoidBackToBackTypes = c.avoidBackToBackTypes.filter(
      (p): p is [IndexType, IndexType] => Array.isArray(p) && p.length === 2
    )
  }
  return out
}

export const SINGAPORE_TIME_ZONE = "Asia/Singapore"

const singaporeDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SINGAPORE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
})

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/

export function singaporeDateParts(now = new Date()): {
  year: number
  month: number
  day: number
  iso: string
} {
  const iso = singaporeDateFormatter.format(now)
  const [year, month, day] = iso.split("-").map(Number)
  return { year, month, day, iso }
}

export const singaporeToday = (now = new Date()): string =>
  singaporeDateParts(now).iso

export const singaporeYear = (now = new Date()): number =>
  singaporeDateParts(now).year

export function singaporeWeekday(now = new Date()): number {
  const { year, month, day } = singaporeDateParts(now)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7
}

export function toSingaporeIsoDate(input: Date | string): string | null {
  if (typeof input === "string" && DATE_ONLY_RE.test(input.trim())) {
    return input.trim()
  }
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return null
  return singaporeToday(date)
}

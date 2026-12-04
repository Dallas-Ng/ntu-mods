import { LATEST_SEMESTER_SQL } from "@/lib/server/db/queries"
import { parseVacancyPage, type VacancyCounts } from "@/lib/vacancy/parse"
import {
  inSlice,
  VACANCY_INTERVAL_MINUTES,
  vacancyMode
} from "@/lib/vacancy/schedule"

/**
 * One minute's slice of the vacancy sweep, run by the cron trigger in
 * src/worker.ts. Reads NTU's public vacancy page for each course in the slice,
 * one request at a time with jittered gaps spread over the minute, and stops at
 * the first sign of trouble. Design and limits: docs/vacancies.md.
 */

export const VACANCY_URL =
  "https://wish.wis.ntu.edu.sg/webexe/owa/aus_vacancy.check_vacancy2"
// Generic on purpose: nothing about the site or its users goes upstream.
const USER_AGENT = "vacancy-sync/1.0"

/** Requests are spread across this much of each minute. */
const RUN_BUDGET_MS = 50_000
/** Stop before the next minute's run starts, whatever the slice size. */
const RUN_DEADLINE_MS = 56_000
const TIMEOUT_MS = 10_000
/** A reply slower than this means NTU is struggling: stop the run. */
const SLOW_MS = 5_000
/** Consecutive failed runs before the breaker pauses all sweeps. */
const FAILURES_TO_TRIP = 3
const FIRST_PAUSE_MS = 30 * 60_000
const MAX_PAUSE_MS = 8 * 60 * 60_000

export interface Breaker {
  /** Failed runs in a row. */
  failures: number
  /** Times the breaker has tripped since the last clean run. */
  trips: number
  /** No sweep before this time, epoch milliseconds. */
  pausedUntil: number
}

const CLOSED: Breaker = { failures: 0, trips: 0, pausedUntil: 0 }

/** The breaker after a run; a clean run closes it. */
export function nextBreaker(prev: Breaker, failed: boolean, now: number) {
  if (!failed) return CLOSED
  const failures = prev.failures + 1
  if (failures < FAILURES_TO_TRIP) return { ...prev, failures }
  const trips = prev.trips + 1
  const pause = Math.min(FIRST_PAUSE_MS * 2 ** (trips - 1), MAX_PAUSE_MS)
  return { failures: 0, trips, pausedUntil: now + pause }
}

export interface SweepDeps {
  db: D1Database
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  random?: () => number
  /** Wall clock, for timing replies and the run deadline. */
  clock?: () => number
}

export interface SweepResult {
  status:
    "paused" | "off" | "no-semester" | "semester-mismatch" | "done" | "stopped"
  sem?: string
  slice?: number
  fetched?: number
  changed?: number
  reason?: string
}

const BREAKER_SQL = "SELECT value FROM vacancy_state WHERE key = 'breaker'"
const SAVE_BREAKER_SQL = `INSERT INTO vacancy_state (key, value) VALUES ('breaker', ?1)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value`
const CODES_SQL = "SELECT DISTINCT code FROM class_indexes WHERE sem = ?1"
const PREVIOUS_SQL = `SELECT code, data FROM vacancy_latest
  WHERE sem = ?1 AND code IN (SELECT value FROM json_each(?2))`
const SAVE_LATEST_SQL = `INSERT INTO vacancy_latest (sem, code, at, data) VALUES (?1, ?2, ?3, ?4)
  ON CONFLICT (sem, code) DO UPDATE SET at = excluded.at, data = excluded.data`
const SAVE_HISTORY_SQL = `INSERT OR IGNORE INTO vacancy_history
  (sem, code, index_key, at, vacancies, waitlist) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** `now` is the cron's scheduled time; it picks the slice and stamps rows. */
export async function runVacancySweep(
  deps: SweepDeps,
  now: number
): Promise<SweepResult> {
  const { db } = deps
  const doFetch = deps.fetch ?? fetch
  const sleep = deps.sleep ?? defaultSleep
  const random = deps.random ?? Math.random
  const clock = deps.clock ?? Date.now

  const savedBreaker = await db.prepare(BREAKER_SQL).first<{ value: string }>()
  const breaker: Breaker = savedBreaker
    ? JSON.parse(savedBreaker.value)
    : CLOSED
  if (breaker.pausedUntil > now) return { status: "paused" }

  const latest = await db.prepare(LATEST_SEMESTER_SQL).first<{ sem: string }>()
  if (!latest) return { status: "no-semester" }
  const sem = latest.sem

  const interval = VACANCY_INTERVAL_MINUTES[vacancyMode(now, sem)]
  if (!interval) return { status: "off", sem }
  const slice = Math.floor(now / 60_000) % interval

  const { results: rows = [] } = await db
    .prepare(CODES_SQL)
    .bind(sem)
    .all<{ code: string }>()
  const codes = shuffle(
    rows.map((r) => r.code).filter((code) => inSlice(code, now, interval)),
    random
  )
  if (!codes.length) return { status: "done", sem, slice, fetched: 0 }

  const { results: previousRows = [] } = await db
    .prepare(PREVIOUS_SQL)
    .bind(sem, JSON.stringify(codes))
    .all<{ code: string; data: string }>()
  const previous = new Map(
    previousRows.map((r) => [
      r.code,
      JSON.parse(r.data) as Record<string, VacancyCounts>
    ])
  )

  const writes: D1PreparedStatement[] = []
  const gap = RUN_BUDGET_MS / codes.length
  const started = clock()
  let fetched = 0
  let changed = 0
  let stop: { status: SweepResult["status"]; reason: string } | null = null

  for (const code of codes) {
    // Jittered gap before every request, so the minute's requests are spread
    // across it rather than bunched at the start.
    await sleep(gap * (0.5 + random()))
    if (clock() - started > RUN_DEADLINE_MS) break

    const t = clock()
    let html: string
    try {
      const res = await doFetch(VACANCY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT
        },
        body: `subj=${encodeURIComponent(code)}`,
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      html = await res.text()
      if (!res.ok) {
        stop = { status: "stopped", reason: `http ${res.status}` }
        break
      }
    } catch (error) {
      stop = { status: "stopped", reason: `fetch ${String(error)}` }
      break
    }
    fetched++
    const ms = clock() - t

    const page = parseVacancyPage(html)
    if (page.kind === "unknown") {
      stop = { status: "stopped", reason: `unexpected page for ${code}` }
      break
    }
    if (page.kind === "ok") {
      // NTU has moved to a semester we have not published yet (or the
      // reverse). Not a fault, so the breaker stays shut; nothing is stored.
      if (page.semester !== sem) {
        stop = {
          status: "semester-mismatch",
          reason: `ntu ${page.semester}, ours ${sem}`
        }
        break
      }
      const before = previous.get(code) ?? {}
      writes.push(
        db
          .prepare(SAVE_LATEST_SQL)
          .bind(sem, code, now, JSON.stringify(page.indexes))
      )
      for (const [index, [vacancies, waitlist]] of Object.entries(
        page.indexes
      )) {
        const old = before[index]
        if (old && old[0] === vacancies && old[1] === waitlist) continue
        changed++
        writes.push(
          db
            .prepare(SAVE_HISTORY_SQL)
            .bind(sem, code, index, now, vacancies, waitlist)
        )
      }
    }
    if (ms > SLOW_MS) {
      stop = { status: "stopped", reason: `slow reply ${ms}ms` }
      break
    }
  }

  const failed = stop?.status === "stopped"
  const after = nextBreaker(breaker, failed, now)
  if (JSON.stringify(after) !== JSON.stringify(breaker))
    writes.push(db.prepare(SAVE_BREAKER_SQL).bind(JSON.stringify(after)))
  if (writes.length) await db.batch(writes)

  return {
    status: stop?.status ?? "done",
    sem,
    slice,
    fetched,
    changed,
    reason: stop?.reason
  }
}

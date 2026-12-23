import { LATEST_SEMESTER_SQL } from "@/lib/server/db/queries"
import { parseVacancyPage, type VacancyCounts } from "@/lib/vacancy/parse"
import {
  inSlice,
  ntuVacancyPageOpen,
  VACANCY_INTERVAL_MINUTES,
  vacancyMode
} from "@/lib/vacancy/schedule"

/**
 * One minute's slice of the vacancy sweep, run by the cron trigger in
 * src/worker.ts. Reads NTU's public vacancy page for each course in the slice,
 * one request at a time with jittered gaps spread over the minute, and stops at
 * the first sign of trouble.
 */

export const VACANCY_URL =
  "https://wish.wis.ntu.edu.sg/webexe/owa/aus_vacancy.check_vacancy2"
// Generic on purpose: nothing about the site or its users goes upstream.
const USER_AGENT = "vacancy-sync/1.0"

/** Requests are spread across this much of each minute. */
const RUN_BUDGET_MS = 40_000
const TIMEOUT_MS = 10_000
/**
 * No request starts after this, so even one that hits the timeout finishes (45s
 *
 * - 10s) before the next minute's run.
 */
const RUN_DEADLINE_MS = 45_000
/**
 * Only one run at a time: the lease outlasts the longest possible run, but ends
 * before the next minute's, so a lease D1 would not let us release never costs
 * that run.
 */
const LEASE_MS = 58_000
/**
 * Requests stop by RUN_DEADLINE_MS and the last may take TIMEOUT_MS, so the
 * run's whole limit stays inside the lease. D1 retries share that limit.
 */
const RUN_LIMIT_MS = Math.min(LEASE_MS, RUN_DEADLINE_MS + TIMEOUT_MS)
/** Wait between retries while D1 is busy with a long export or import. */
const DB_RETRY_MS = 1_000
/** A reply slower than this means NTU is struggling: stop the run. */
const SLOW_MS = 5_000
/** Consecutive failed runs before the breaker first pauses all sweeps. */
const FAILURES_TO_TRIP = 3
const FIRST_PAUSE_MS = 30 * 60_000
const MAX_PAUSE_MS = 8 * 60 * 60_000
/** Trips at which the pause reaches MAX_PAUSE_MS; the count stops there. */
const MAX_TRIPS = Math.ceil(Math.log2(MAX_PAUSE_MS / FIRST_PAUSE_MS)) + 1
/** The longest NTU's Retry-After is honoured for. */
const MAX_RETRY_AFTER_MS = 24 * 60 * 60_000
/** NTU is on another semester: check again after this. */
const MISMATCH_PAUSE_MS = 60 * 60_000
/** Consecutive mismatched runs before the result carries an alert. */
const MISMATCH_ALERT_RUNS = 6

export interface Breaker {
  /** Failed runs in a row. */
  failures: number
  /** Times the breaker has tripped since the last clean run. */
  trips: number
  /** No sweep before this time, epoch milliseconds. */
  pausedUntil: number
  /** Consecutive runs that found NTU on another semester. */
  mismatches: number
}

const CLOSED: Breaker = { failures: 0, trips: 0, pausedUntil: 0, mismatches: 0 }

/**
 * The breaker after a run. A clean run closes it, clearing the failures and the
 * mismatch count; a failed run leaves the mismatch count alone. Closed, it
 * trips after FAILURES_TO_TRIP failed runs in a row; once it has tripped
 * (half-open), the first failure trips it again. Each trip doubles the pause,
 * capped at MAX_PAUSE_MS. `retryAfterMs`, from NTU's Retry-After header, trips
 * it at once and sets the pause to at least that long; the trip count jumps to
 * match, so the pause after a long Retry-After does not shrink back to 30
 * minutes.
 */
export function nextBreaker(
  prev: Breaker,
  failed: boolean,
  now: number,
  retryAfterMs = 0
): Breaker {
  if (!failed) return CLOSED
  const failures = prev.failures + 1
  if (!retryAfterMs && prev.trips === 0 && failures < FAILURES_TO_TRIP)
    return { ...prev, failures }
  const asked = Math.min(retryAfterMs, MAX_RETRY_AFTER_MS)
  // The trip whose back-off first covers what NTU asked for.
  const askedTrips = asked
    ? Math.ceil(Math.log2(Math.max(asked, FIRST_PAUSE_MS) / FIRST_PAUSE_MS)) + 1
    : 0
  const trips = Math.min(Math.max(prev.trips + 1, askedTrips), MAX_TRIPS)
  const backoff = Math.min(FIRST_PAUSE_MS * 2 ** (trips - 1), MAX_PAUSE_MS)
  const pause = Math.max(backoff, asked)
  return {
    failures: 0,
    trips,
    pausedUntil: now + pause,
    mismatches: prev.mismatches
  }
}

/** Retry-After as milliseconds from now: seconds or an HTTP date. 0 if absent. */
export function retryAfterMs(header: string | null, now: number): number {
  if (!header) return 0
  // Seconds are digits only; Number() would also take "0x1e" or "1e3".
  if (/^\s*\d+\s*$/.test(header)) return Number(header) * 1000
  const date = Date.parse(header)
  return Number.isFinite(date) ? Math.max(0, date - now) : 0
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
    | "paused"
    | "busy"
    | "db-busy"
    | "off"
    | "closed"
    | "no-semester"
    | "semester-mismatch"
    | "done"
    | "stopped"
  sem?: string
  slice?: number
  fetched?: number
  changed?: number
  reason?: string
  /** Set when NTU has been on another semester for hours, not just once. */
  alert?: string
}

const BREAKER_SQL = "SELECT value FROM vacancy_state WHERE key = 'breaker'"
const START_SQL = `SELECT (${BREAKER_SQL}) AS breaker, (${LATEST_SEMESTER_SQL}) AS sem`
const SAVE_BREAKER_SQL = `INSERT INTO vacancy_state (key, value) VALUES ('breaker', ?1)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value`
// Taken only when free or expired, in one statement, so two runs cannot both
// hold it. Released at the end of the run.
const TAKE_LEASE_SQL = `INSERT INTO vacancy_state (key, value) VALUES ('lease', ?1)
  ON CONFLICT (key) DO UPDATE SET value = excluded.value
  WHERE CAST(vacancy_state.value AS INTEGER) < ?2`
const RELEASE_LEASE_SQL =
  "DELETE FROM vacancy_state WHERE key = 'lease' AND value = ?1"
const CODES_SQL = "SELECT DISTINCT code FROM class_indexes WHERE sem = ?1"
const PREVIOUS_SQL = `SELECT code, data FROM vacancy_latest
  WHERE sem = ?1 AND code IN (SELECT value FROM json_each(?2))`
const SAVE_LATEST_SQL = `INSERT INTO vacancy_latest (sem, code, at, data) VALUES (?1, ?2, ?3, ?4)
  ON CONFLICT (sem, code) DO UPDATE SET at = excluded.at, data = excluded.data`
const SAVE_HISTORY_SQL = `INSERT OR IGNORE INTO vacancy_history
  (sem, code, index_key, at, vacancies, waitlist) VALUES (?1, ?2, ?3, ?4, ?5, ?6)`

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** D1 rejects every query while it runs a long export or import. */
function isDbBusy(error: unknown): boolean {
  const message = errorMessage(error)
  return (
    message.includes("long-running export") ||
    message.includes("long-running import")
  )
}

/**
 * Retry a D1 call while it is busy with an export or import, until `deadline`
 * (a clock() time). Any other error is rethrown at once.
 */
async function retryDbBusy<T>(
  call: () => Promise<T>,
  sleep: (ms: number) => Promise<void>,
  clock: () => number,
  deadline: number
): Promise<T> {
  let waited = 0
  const started = clock()
  for (;;) {
    try {
      return await call()
    } catch (error) {
      if (!isDbBusy(error)) throw error
      const now = Math.max(clock(), started + waited)
      if (now >= deadline) throw error
      const wait = Math.min(DB_RETRY_MS, deadline - now)
      waited += wait
      await sleep(wait)
      if (Math.max(clock(), started + waited) >= deadline) throw error
    }
  }
}

/**
 * A missing or unreadable breaker row reads as closed, so it cannot wedge the
 * sweep.
 */
function readBreaker(value: string | undefined): Breaker {
  if (!value) return CLOSED
  try {
    const b = JSON.parse(value) as Partial<Breaker>
    return {
      failures: Number(b.failures) || 0,
      trips: Number(b.trips) || 0,
      pausedUntil: Number(b.pausedUntil) || 0,
      mismatches: Number(b.mismatches) || 0
    }
  } catch {
    return CLOSED
  }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

async function releaseLease(db: D1Database, token: string): Promise<void> {
  try {
    await db.prepare(RELEASE_LEASE_SQL).bind(token).run()
  } catch (error) {
    // Busy release must not hide the result; the lease expires before the next
    // run.
    if (!isDbBusy(error)) throw error
  }
}

/** `now` is the cron's scheduled time; it picks the slice and stamps rows. */
export async function runVacancySweep(
  deps: SweepDeps,
  now: number
): Promise<SweepResult> {
  const { db } = deps
  const clock = deps.clock ?? Date.now
  const deadline = clock() + RUN_LIMIT_MS

  // Both reads in one query, so one D1 round trip.
  let state: { breaker: string | null; sem: string | null } | null
  try {
    state = await db
      .prepare(START_SQL)
      .first<{ breaker: string | null; sem: string | null }>()
  } catch (error) {
    if (isDbBusy(error))
      return { status: "db-busy", reason: errorMessage(error) }
    throw error
  }
  const breaker = readBreaker(state?.breaker ?? undefined)
  if (breaker.pausedUntil > now) return { status: "paused" }
  if (!state?.sem) return { status: "no-semester" }
  const sem = state.sem

  const interval = VACANCY_INTERVAL_MINUTES[vacancyMode(now, sem)]
  if (!interval) return { status: "off", sem }
  // NTU's page is closed overnight. Asking would only get its notice back, and
  // counting that as a failure would trip the breaker every night.
  if (!ntuVacancyPageOpen(now)) return { status: "closed", sem }

  // The expiry doubles as this run's token, so a run that overran its lease
  // cannot release the next run's.
  const token = String(clock() + LEASE_MS)
  let lease
  try {
    lease = await db.prepare(TAKE_LEASE_SQL).bind(token, clock()).run()
  } catch (error) {
    if (isDbBusy(error))
      return { status: "db-busy", sem, reason: errorMessage(error) }
    throw error
  }
  if (!lease.meta.changes) return { status: "busy", sem }
  try {
    return await sweepSlice(deps, now, sem, interval, breaker, deadline)
  } catch (error) {
    if (isDbBusy(error))
      return { status: "db-busy", sem, reason: errorMessage(error) }
    throw error
  } finally {
    await releaseLease(db, token)
  }
}

async function sweepSlice(
  deps: SweepDeps,
  now: number,
  sem: string,
  interval: number,
  breaker: Breaker,
  deadline: number
): Promise<SweepResult> {
  const { db } = deps
  const doFetch = deps.fetch ?? fetch
  const sleep = deps.sleep ?? defaultSleep
  const random = deps.random ?? Math.random
  const clock = deps.clock ?? Date.now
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
  let retryAfter = 0

  for (const [i, code] of codes.entries()) {
    // Request i starts at a random point in its own gap-wide window, measured
    // from the start of the run, so reply times are absorbed by the gaps
    // rather than added to them, and the requests stay spread over the budget.
    const at = started + (i + random()) * gap
    await sleep(Math.max(0, at - clock()))
    if (clock() - started > RUN_DEADLINE_MS) {
      stop = {
        status: "done",
        reason: `deadline, ${codes.length - i} left for next pass`
      }
      break
    }
    // Checked against the clock before every request, so a run that crosses
    // 10pm stops on time instead of waiting for NTU's notice. What was read
    // before then is still saved.
    if (!ntuVacancyPageOpen(clock())) {
      stop = {
        status: "closed",
        reason: `closing time, ${codes.length - i} left for tomorrow`
      }
      break
    }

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
        retryAfter = retryAfterMs(res.headers.get("Retry-After"), clock())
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
    // A run that straddles 10pm: stop without counting it as a failure.
    if (page.kind === "closed") {
      stop = { status: "closed", reason: "ntu page closed for the night" }
      break
    }
    if (page.kind === "unknown") {
      stop = { status: "stopped", reason: `unexpected page for ${code}` }
      break
    }
    if (page.kind === "ok") {
      // NTU has moved to a semester we have not published yet (or the
      // reverse). Nothing is stored, and the sweep checks hourly until the
      // data refresh catches up.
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
  const mismatched = stop?.status === "semester-mismatch"
  const after = mismatched
    ? // Not a fault, so the back-off counters are untouched; just ask less
      // often, and remember how long this has gone on.
      {
        ...breaker,
        mismatches: breaker.mismatches + 1,
        pausedUntil: now + MISMATCH_PAUSE_MS
      }
    : nextBreaker(breaker, failed, now, retryAfter)
  if (JSON.stringify(after) !== JSON.stringify(breaker))
    writes.push(db.prepare(SAVE_BREAKER_SQL).bind(JSON.stringify(after)))
  if (writes.length) {
    try {
      await retryDbBusy(() => db.batch(writes), sleep, clock, deadline)
    } catch (error) {
      if (!isDbBusy(error)) throw error
      // Keep why the run stopped: the breaker row was in the lost batch.
      const reason = [stop?.reason, errorMessage(error)]
        .filter(Boolean)
        .join("; ")
      return { status: "db-busy", sem, slice, fetched, reason }
    }
  }

  // A mismatch that has lasted this long needs a human: a data refresh has not
  // caught up, and the sweep can go on checking hourly indefinitely.
  const alert =
    stop?.status === "semester-mismatch" &&
    after.mismatches >= MISMATCH_ALERT_RUNS
      ? `semester mismatch for ${after.mismatches} hours: ${stop.reason}`
      : undefined

  return {
    status: stop?.status ?? "done",
    sem,
    slice,
    fetched,
    changed,
    reason: stop?.reason,
    alert
  }
}

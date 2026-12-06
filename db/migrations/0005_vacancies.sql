-- Index vacancies from NTU's public "Check Vacancies" page, written by the
-- scheduled sweep (src/lib/server/vacancy/sweep.ts) and read by
-- /api/vacancies. See docs/vacancies.md.
-- Not touched by reseed-d1.mjs or load-semester.mjs.

-- The newest reading per course. data is {"<index>": [vacancies, waitlist]}.
-- at is when NTU was asked, in epoch milliseconds.
CREATE TABLE vacancy_latest (
  sem  TEXT NOT NULL,  -- "2026_2"
  code TEXT NOT NULL,  -- "SC2002"
  at   INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (sem, code)
) WITHOUT ROWID;

-- Demand history: one row each time an index's numbers change (and the first
-- time it is seen), never a row per sweep. An index that stays at 0/0 for the
-- whole semester costs one row.
CREATE TABLE vacancy_history (
  sem        TEXT NOT NULL,
  code       TEXT NOT NULL,
  index_key  TEXT NOT NULL,
  at         INTEGER NOT NULL,
  vacancies  INTEGER NOT NULL,
  waitlist   INTEGER NOT NULL,
  PRIMARY KEY (sem, code, index_key, at)
) WITHOUT ROWID;

-- Small key/value state for the sweep, such as the back-off circuit breaker.
CREATE TABLE vacancy_state (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Finding the newest reading (ORDER BY at DESC LIMIT 1) otherwise scans the table.
CREATE INDEX IF NOT EXISTS vacancy_latest_at ON vacancy_latest (at);

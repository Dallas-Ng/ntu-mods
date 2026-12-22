# API and MCP metrics

`/mcp`, `/api/modules/:code`, `/api/programme-au`, `/api/vacancies`, `/api/vacancy-history` and `/api/walk` write one Workers Analytics Engine point per request to `ntu_mods_api_metrics` (binding `API_METRICS`). Schema and privacy rules: `src/lib/server/metrics.ts`. No binding in previews or local dev, so writes are skipped. Kill switch: the `API_METRICS_DISABLED` secret, set like `MCP_DISABLED`. Writes never block or retry (`writeDataPoint` only queues; the runtime sends after the response), and a throw pauses them for a minute. Data is kept three months.

Columns: `index1`/`blob1` surface (`mcp` per tool call, `mcp_http` per `/mcp` request incl. rejections, `module_api`, `programme_au`, `vacancies`, `vacancy_history`, `walk`; never add `mcp` and `mcp_http`), `blob2` tool/method/route, `blob3` outcome (`ok`, `client_error`, `rate_limited`, `server_error`, `tool_error`, `error`), `blob4` client, `blob5` `hit`/`miss` of the worker's own `caches.default` (vacancy and walk routes), `double1` I/O wait in ms (CPU time reads as 0), `double2` = 1, `blob6` schema version, `double3` HTTP status (0 for tool calls). Columns are permanent: append, never reorder or reuse; rules in `metrics.ts`. Workers Cache hits skip the worker, so every surface but `/mcp` counts edge misses only. `mcp` counts calls that reached a tool; bad arguments and unknown tools show only in `mcp_http`, as `tools/call` 200 (JSON-RPC errors are HTTP 200). Route `""` = rejected before the body was parsed.

Query: `POST https://api.cloudflare.com/client/v4/accounts/<id>/analytics_engine/sql` with a token that has Account Analytics Read, one SQL statement per request. Unverified against live data.

```sql
-- daily requests by surface
SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1, SUM(_sample_interval * double2) AS n
FROM ntu_mods_api_metrics WHERE timestamp > NOW() - INTERVAL '30' DAY GROUP BY day, blob1 ORDER BY day
-- top tools and clients
SELECT blob2, blob4, SUM(_sample_interval * double2) AS n
FROM ntu_mods_api_metrics WHERE index1 = 'mcp' AND timestamp > NOW() - INTERVAL '7' DAY GROUP BY blob2, blob4 ORDER BY n DESC LIMIT 25
-- outcome mix (rate limits, errors)
SELECT blob1, blob3, SUM(_sample_interval * double2) AS n
FROM ntu_mods_api_metrics WHERE timestamp > NOW() - INTERVAL '7' DAY GROUP BY blob1, blob3 ORDER BY n DESC
-- p95 latency of served requests
SELECT blob1, blob2, quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms
FROM ntu_mods_api_metrics WHERE blob3 = 'ok' AND timestamp > NOW() - INTERVAL '7' DAY GROUP BY blob1, blob2
```

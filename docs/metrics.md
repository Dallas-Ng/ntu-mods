# API and MCP metrics

`/mcp`, `/api/modules/:code`, `/api/vacancies` and `/api/vacancy-history` write one Workers Analytics Engine point per request to `ntu_mods_api_metrics` (binding `API_METRICS`). Schema and privacy rules: `src/lib/server/metrics.ts`. No binding in previews or local dev, so writes are skipped. Data is kept three months.

Columns: `index1`/`blob1` surface (`mcp` per tool call, `mcp_http` per `/mcp` request incl. rejections, `module_api`, `vacancies`, `vacancy_history`; never add `mcp` and `mcp_http`), `blob2` tool/method/route, `blob3` HTTP status or `ok`/`tool_error`/`error`, `blob4` client, `blob5` `hit`/`miss` (vacancy routes), `double1` ms, `double2` = 1. Edge-cached responses skip the worker, so `module_api` counts misses only.

Query: `POST https://api.cloudflare.com/client/v4/accounts/<id>/analytics_engine/sql` with a token that has Account Analytics Read, SQL as the body. Unverified against live data.

```sql
-- daily requests by surface
SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1, SUM(_sample_interval * double2) AS n
FROM ntu_mods_api_metrics WHERE timestamp > NOW() - INTERVAL '30' DAY GROUP BY day, blob1 ORDER BY day
-- top tools and clients
SELECT blob2, blob4, SUM(_sample_interval * double2) AS n
FROM ntu_mods_api_metrics WHERE index1 = 'mcp' AND timestamp > NOW() - INTERVAL '7' DAY GROUP BY blob2, blob4 ORDER BY n DESC LIMIT 25
-- status mix (429s, 5xx)
SELECT blob1, blob3, SUM(_sample_interval * double2) AS n
FROM ntu_mods_api_metrics WHERE timestamp > NOW() - INTERVAL '7' DAY GROUP BY blob1, blob3 ORDER BY n DESC
-- p95 latency
SELECT blob1, blob2, quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms
FROM ntu_mods_api_metrics WHERE timestamp > NOW() - INTERVAL '7' DAY GROUP BY blob1, blob2
```

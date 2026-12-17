# Scrubs infrastructure identifiers from command output before it reaches a
# public GitHub Actions log. Secrets are masked by GitHub already; this covers
# what tools print on their own (wrangler's database, account and zone IDs,
# signed URLs, account emails). Used as: cmd 2>&1 | sed -E -f scripts/ci/redact-log.sed
s/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/<id>/g
s/[0-9a-fA-F]{32,}/<id>/g
s/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/<email>/g
s#(https?://[^/[:space:]"']+)[^[:space:]"']*#\1/<redacted>#g
s/("?(bookmark|account_id|accountId|zone_id|database_id|uuid)"?[[:space:]]*[:=][[:space:]]*)"?[^",[:space:]]+"?/\1<redacted>/g

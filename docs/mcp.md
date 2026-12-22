# MCP server

Part of [NTUMods](../README.md). System overview: [architecture.md](architecture.md). Deployment and the kill switch: [deployment.md](deployment.md#mcp-server).

A public, read-only [MCP](https://modelcontextprotocol.io) server at `https://ntumods.com/mcp`. Tool definitions, handlers, limits and tests live in `src/lib/server/mcp/` and `tests/`.

**Directory listings.** The same server is submitted to the Claude connectors directory (`https://claude.ai/directory/ntumods`, still being published) and, later, OpenAI's app directory. The URLs live in `siteConfig.links` (`claudeDirectory`, `openaiDirectory`) and feed `directoryListings` in `src/lib/developers/mcp-docs.ts`. Anthropic's docs give directory listing URLs the form `claude.ai/directory/connectors/SLUG`, so check `claudeDirectory` once the listing is approved. A `null` URL renders "coming soon" on `/developers/mcp`. Set it when the listing goes live, then add the changelog entry. The MCP guide article was folded into the developer docs, and `/articles/ntu-mods-mcp-server-guide` redirects to `/developers/mcp`.

**MCP registry.** The server is also published to the official MCP registry (`registry.modelcontextprotocol.io`, mirrored by GitHub's registry at `github.com/mcp`) as `com.ntumods/mcp`. Its manifest is `server.json`; `.github/workflows/mcp-publish.yml` validates and publishes it on a push to `main` that changes `server.json`, or by manual dispatch. Publishing uses HTTP domain auth with the public key at `public/.well-known/mcp-registry-auth` and the `MCP_REGISTRY_PRIVATE_KEY` secret. To release a new listing, bump `version` in `server.json` and `MCP_SERVER_VERSION` together. To rotate the key, regenerate an Ed25519 key, replace the public key file, then update the secret.

**Setup pages.** Menu names for the GUI clients were written from vendor docs and change often, so recheck them when a client updates.

## Shared names

Every public API and tool uses the same names, so what works in one works in the others:

- **`code`**: a module code. **`query`**: search text, at most `MAX_QUERY_LENGTH` characters.
- **`limit`**: how many results to return. `/api/programme-au` lowers a higher number to its maximum, while `/mcp` rejects it, because the tool schema states the maximum. In the result, **`total`** counts every match and **`shown`** is how many came back.
- **`year`** and **`semester`**: passed together, or both left out for the latest semester.
- **Semester code**: `2026;2` in tool results and records. `2026_2` is the same code in file names and the `/api/vacancies` feed.

`get_programme_au` and `GET /api/programme-au` share one input check (`programmeAuArgs`) and one result builder (`queryProgrammeAu`). REST only turns the query text into booleans first, allows a higher `limit`, and answers 404 for an unknown `id`. `tests/policy/api-names.test.ts` fails if their inputs drift apart.

An input that cannot match anything (an unknown cohort, a date in another format) is an error, never an empty result.

## Analytics

Each finished tool call sends one PostHog `$mcp_tool_call`, and each 2025 `initialize` handshake one `$mcp_initialize`, so the MCP Analytics dashboard works. The code is `src/lib/server/mcp/analytics.ts`, written by hand from PostHog's [other-languages guide](https://posthog.com/docs/mcp-analytics/installation/other-languages) because `@posthog/mcp` wraps the Node SDK server, not this Workers handler.

- **Anonymous.** There is no sign-in, so every request gets a fresh `ses_<UUIDv7>` that is also its distinct ID, with no person profile and no GeoIP (PostHog would only see the Worker's IP). The server is stateless and issues no `Mcp-Session-Id`, so calls in one conversation are not grouped.
- **Never sent:** arguments, results, error messages, or a `context` (intent) argument. Search queries are free text typed by students, and each of these would need PostHog's redaction pass first. Errors carry only `$mcp_error_type` (`ToolError` or `internal`).
- **Sent:** tool name and description, duration, error flag, server name and version, and what the client says about itself (`clientInfo`, protocol version, capabilities, `User-Agent`, `X-Anthropic-Client`).
- Unexpected failures also go to error tracking via `reportServerError` (feature `mcp`, at most one a minute per isolate).
- Off without `PUBLIC_POSTHOG_TOKEN` (local dev, forks). Sending happens after the response via `waitUntil`, and any failure is swallowed.
- Usage counts also go to Workers Analytics Engine: [metrics.md](metrics.md).

## Kill switch

Set the `MCP_DISABLED` secret to any value and `/mcp` answers 503 on the next request. It is a secret, so deploys keep it, and it needs no build and no paid plan. Commands and the dashboard path are in [deployment.md](deployment.md#mcp-server). Remove the secret to turn the server back on.

A Cloudflare WAF rule is not a better switch here. WAF rate rules count per data center, never globally, and on the Free plan they can only count by IP with a 10 second window.

## Known risks and open items

- **No per-user limit.** A determined caller can use up to 3000 calls a minute per IP per location. Cost per call is bounded, so this is a billing risk, not an outage risk. The kill switch and billing alerts are the backstop.
- **Shared vendor IPs.** If one vendor sends most traffic through few IPs, the ceiling could throttle real students. Watch 429s by `client` and raise the limit if needed.
- **Campus NAT on the existing site.** `MODULE_API_LIMITER` and `WALK_LIMITER` allow 60 requests a minute per IP, so many students behind NTU's NAT share that budget. Check the logs for 429s from `155.69.0.0/16`.
- **Data freshness.** `DB` and `src/data/api` are published separately, so `get_module` and `get_module_indexes` can briefly disagree with the static tools after a data refresh. Each response carries its semester. The D1 cache is keyed by the data version, and the latest-semester lookup is re-read at most every 10 minutes.
- **Client support churn.** Support for ChatGPT plans is unclear (OpenAI's help page lists Business and Enterprise/Edu; Plus and Pro are inconsistently documented), and some clients may still speak only the 2025 protocol. The docs tell people to check their plan.
- **Not verified:** that all campus traffic leaves from `155.69.0.0/16`, and real-client behaviour in Claude (Free and Pro), ChatGPT developer mode, Claude Code and Cursor. Test each before announcing changes.

# Markdown for agents

Part of [NTUMods](../README.md). Deployment: [deployment.md](deployment.md).

This page covers the external Cloudflare dashboard configuration that serves the Markdown files. Code and URL conventions live in the build and `src/`.

## Serve Markdown at the HTML URL

Once the build is live, add two **URL Rewrite Rules** in the
`ntumods.com` zone. Choose **Custom filter expression** and preserve the
query string for both.

These Free-plan filters match a single media type of `text/markdown` or
`text/plain`. Requests with weighted lists keep their default HTML response.
Both matched media types return `text/markdown; charset=utf-8`. This setup
does not estimate a token count.

For **Markdown for agents – homepage**, use the following filter and set
**Path → Rewrite to → Static** to `/index.md`.

```text
http.host eq "ntumods.com"
and http.request.method in {"GET" "HEAD"}
and lower(trim(http.request.headers["accept"][0])) in {"text/markdown" "text/plain"}
and http.request.uri.path eq "/"
```

For **Markdown for agents – pages**, use the following filter and set
**Path → Rewrite to → Dynamic** to `concat(http.request.uri.path, ".md")`.

```text
http.host eq "ntumods.com"
and http.request.method in {"GET" "HEAD"}
and lower(trim(http.request.headers["accept"][0])) in {"text/markdown" "text/plain"}
and not ends_with(http.request.uri.path, "/")
and not (http.request.uri.path wildcard "*.*")
and not (http.request.uri.path wildcard "/_*")
and not (http.request.uri.path wildcard "/api/*")
and not (http.request.uri.path wildcard "/ingest/*")
and not (http.request.uri.path wildcard "/data/*")
and not (http.request.uri.path wildcard "/mcp/*")
and not http.request.uri.path in {"/mcp" "/stars" "/mod" "/help" "/fgo" "/settings" "/articles/ntu-mods-mcp-server-guide" "/articles/ntu-ai-agents-webmcp-guide"}
```

Add a **Response Header Transform Rule** with **Add static** to append
`Vary: Accept` on both representations. Start with the second rewrite
filter, remove the Accept and trailing-slash checks, and replace each
`http.request.uri.path` with `raw.http.request.uri.path`.

After activation, check the following requests in both orders to verify that
cached HTML and Markdown stay separate.

```sh
curl -fsSI https://ntumods.com/
curl -fsSI -H 'Accept: text/markdown' https://ntumods.com/
curl -fsSI https://ntumods.com/mods
curl -fsSI -H 'Accept: text/markdown' https://ntumods.com/mods
curl -fsSI -H 'Accept: text/plain' https://ntumods.com/mods
```

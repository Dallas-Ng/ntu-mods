// Registers the WebMCP tools from a page script, so pages that need no React
// for anything else do not download it. This used to be a React island on
// every page. Browsers without WebMCP return before any tool code is fetched.
const supported = "modelContext" in document || "modelContext" in navigator

if (supported) {
  Promise.all([
    import("@/lib/webmcp/core"),
    import("@/lib/webmcp/definitions"),
    import("@/lib/webmcp/handlers")
  ])
    .then(([{ registerTools }, { WEBMCP_TOOLS }, { webMcpHandlers }]) => {
      registerTools(WEBMCP_TOOLS, webMcpHandlers, window.location.pathname)
    })
    // Experimental: a failed chunk load (stale deploy) must not surface as an error.
    .catch(() => {})
}

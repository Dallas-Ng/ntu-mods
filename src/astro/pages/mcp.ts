import type { APIRoute } from "astro"

import { handleMcpRequest } from "@/lib/server/mcp/runtime"

export const prerender = false

// ALL, so GET and DELETE reach the endpoint and get a proper 405.
export const ALL: APIRoute = ({ request, url }) =>
  handleMcpRequest(request, url.origin)

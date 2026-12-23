import type { APIRoute } from "astro"

import { siteConfig } from "@/config/site"
import { MCP_TOPICS } from "@/lib/mcp/topics"
import { MCP_SERVER_VERSION } from "@/lib/server/mcp/analytics"

export const prerender = true

export const GET: APIRoute = () =>
  Response.json(
    {
      $schema:
        "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
      name: "com.ntumods/ntumods",
      title: siteConfig.name,
      version: MCP_SERVER_VERSION,
      description: `Read-only access to NTU ${MCP_TOPICS}. No sign-in required.`,
      websiteUrl: siteConfig.url,
      remotes: [
        {
          type: "streamable-http",
          url: `${siteConfig.url}/mcp`
        }
      ]
    },
    { headers: { "Content-Type": "application/mcp-server-card+json" } }
  )

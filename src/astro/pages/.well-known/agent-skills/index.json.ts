import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import type { APIRoute } from "astro"

import { siteConfig } from "@/config/site"

export const prerender = true

export const GET: APIRoute = async () => {
  const name = "ntu-module-lookup"
  const path = `/.well-known/agent-skills/${name}/SKILL.md`
  const artifact = await readFile(`public${path}`)
  // Repeats the skill's own description, so the two cannot drift.
  const [, description] = /^description: (.+)$/m.exec(artifact.toString())!

  return Response.json({
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: [
      {
        name,
        type: "skill-md",
        description,
        url: `${siteConfig.url}${path}`,
        digest: `sha256:${createHash("sha256").update(artifact).digest("hex")}`
      }
    ]
  })
}

/**
 * Reads the `name` and `description` from a SKILL.md file's YAML frontmatter
 * (https://agentskills.io/specification). Only the plain `key: value` lines the
 * spec requires are read; the files are ours, so no YAML parser is needed.
 */
export function skillFrontmatter(markdown: string): {
  name: string
  description: string
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(markdown)
  if (!match) throw new Error("SKILL.md has no frontmatter")
  const fields = new Map<string, string>()
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([a-z][a-z-]*):\s*(.*)$/.exec(line)
    if (field) fields.set(field[1], field[2].trim())
  }
  const name = fields.get("name")
  const description = fields.get("description")
  if (!name || !description) {
    throw new Error("SKILL.md frontmatter needs a name and a description")
  }
  return { name, description }
}

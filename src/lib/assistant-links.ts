import { siteConfig } from "@/config/site"

/**
 * A link cannot turn a connector on, so each prompt also names a public page
 * with the same data. It has to be an exact address: Claude opens only
 * addresses it has been given, never ones it works out.
 */
export const withFallback = (prompt: string, source: string, hint?: string) =>
  [
    `${prompt}\n\nIf you do not have the NTUMods tools, read ${siteConfig.url}${source} instead.`,
    hint,
    "If you cannot open a page, tell me and do not guess."
  ]
    .filter(Boolean)
    .join(" ")

/**
 * For a student who sends the examples as they are. It is worded so that
 * someone who has filled in their own details is not asked for them again.
 */
const BLANKS_NOTE = "If anything is still in [brackets], ask me for it first."

const openText = (prompt: string) =>
  encodeURIComponent(
    /\[[^\]]+\]/.test(prompt) ? `${prompt} ${BLANKS_NOTE}` : prompt
  )

/** Links that open a new chat with the prompt already typed in. */
export const claudePromptUrl = (prompt: string) =>
  `https://claude.ai/new?q=${openText(prompt)}`

export const chatgptPromptUrl = (prompt: string) =>
  `https://chatgpt.com/?q=${openText(prompt)}`

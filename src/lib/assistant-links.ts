import { siteConfig } from "@/config/site"

/**
 * A link cannot turn a connector on, so each prompt also names a public page
 * with the same data. It has to be an exact address: Claude opens only
 * addresses it has been given, never ones it works out.
 */
export const withFallback = (prompt: string, source: string) =>
  `${prompt}\n\nIf you do not have the NTUMods tools, read ${siteConfig.url}${source} instead. If you cannot open it, tell me and do not guess.`

/**
 * Neither site promises to wait for the student to press send, so an opened
 * prompt with [blanks] also has the assistant ask for the real details first.
 */
const BLANKS_NOTE =
  "The parts in [brackets] are examples. Ask me for my own details before you start."

const openText = (prompt: string) =>
  encodeURIComponent(
    /\[[^\]]+\]/.test(prompt) ? `${prompt}\n\n${BLANKS_NOTE}` : prompt
  )

/** Links that open a new chat with the prompt already typed in. */
export const claudePromptUrl = (prompt: string) =>
  `https://claude.ai/new?q=${openText(prompt)}`

export const chatgptPromptUrl = (prompt: string) =>
  `https://chatgpt.com/?q=${openText(prompt)}`

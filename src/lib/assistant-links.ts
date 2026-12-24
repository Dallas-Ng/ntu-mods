/**
 * Links that open a new chat with the prompt already typed in. Neither site
 * promises to wait for the student to press send, so a prompt with [blanks]
 * also tells the assistant to ask for the real details first.
 */
const BLANKS_NOTE =
  "The parts in [brackets] are examples. Ask me for my own details before you start."

const openText = (prompt: string) =>
  encodeURIComponent(
    /\[[^\]]+\]/.test(prompt) ? `${prompt}\n\n${BLANKS_NOTE}` : prompt
  )

export const claudePromptUrl = (prompt: string) =>
  `https://claude.ai/new?q=${openText(prompt)}`

export const chatgptPromptUrl = (prompt: string) =>
  `https://chatgpt.com/?q=${openText(prompt)}`

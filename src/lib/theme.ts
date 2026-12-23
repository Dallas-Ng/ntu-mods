// The theme without React, so page scripts can use it too.
export type Theme = "light" | "dark" | "system"

/**
 * In the order the switcher shows them; the inline script in BaseLayout has a
 * copy.
 */
export const THEMES: readonly Theme[] = ["dark", "light", "system"]

export const THEME_STORAGE_KEY = "theme"
/** Fired on window after the theme, or the colours it resolves to, change. */
export const THEME_CHANGE_EVENT = "ntumods:theme-change"

export const getSystemTheme = (): "light" | "dark" =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light"

export const readStoredTheme = (): Theme => {
  if (typeof window === "undefined") return "dark"
  try {
    return (localStorage.getItem(THEME_STORAGE_KEY) as Theme | null) ?? "dark"
  } catch {
    return "dark"
  }
}

export const applyTheme = (theme: Theme) => {
  const resolved = theme === "system" ? getSystemTheme() : theme
  const root = document.documentElement
  // Switch every colour in one frame: .theme-switching turns transitions off
  // (globals.css) while the class flips, then comes off after the repaint.
  root.classList.add("theme-switching")
  root.classList.toggle("dark", resolved === "dark")
  root.style.setProperty(
    "--theme-index",
    String(Math.max(0, THEMES.indexOf(theme)))
  )
  void root.offsetHeight
  requestAnimationFrame(() =>
    requestAnimationFrame(() => root.classList.remove("theme-switching"))
  )
}

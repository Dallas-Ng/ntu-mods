"use client"

import { useCallback, useEffect, useState } from "react"

import {
  applyTheme,
  getSystemTheme,
  readStoredTheme,
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  type Theme
} from "@/lib/theme"

export function useTheme() {
  // Same value on the server and the first client render ("dark" is the stored
  // default); reading localStorage here made the SSR'd navbar disagree with
  // the client for light-theme users and forced a hydration re-render.
  const [theme, setThemeState] = useState<Theme>("dark")

  useEffect(() => {
    setThemeState(readStoredTheme())
  }, [])

  // The page script (@/astro/lib/appearance) follows the device while the
  // theme is "system", and other tabs; both arrive here as the change event.
  useEffect(() => {
    const syncFromStorage = () => setThemeState(readStoredTheme())
    window.addEventListener(THEME_CHANGE_EVENT, syncFromStorage)
    return () => window.removeEventListener(THEME_CHANGE_EVENT, syncFromStorage)
  }, [])

  const setTheme = useCallback((next: Theme) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {}
    applyTheme(next)
    setThemeState(next)
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
  }, [])

  const resolvedTheme = theme === "system" ? getSystemTheme() : theme

  return { theme, setTheme, resolvedTheme }
}

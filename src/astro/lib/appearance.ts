// Applies the saved appearance settings from a page script, so pages that do
// not use React or the store for anything else do not download either. The
// appearance used to be written by a React island mounted on every page.
//
// The theme class is set by the inline script in BaseLayout before this runs;
// the settings UI still applies live edits through the store (bound.state.ts).
import type { AppearanceSettings } from "@/config/appearance-settings"
import { applyAppearance } from "@/lib/apply-appearance"
import { applyTheme, readStoredTheme, THEME_CHANGE_EVENT } from "@/lib/theme"

const STORAGE_KEY = "ntu-mods"

const readStoredAppearance = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return undefined

    const parsed = JSON.parse(raw) as {
      state?: { settings?: { appearance?: Partial<AppearanceSettings> } }
    }
    return parsed.state?.settings?.appearance
  } catch {
    // Storage can be blocked or hold something else; the defaults still fit.
    return undefined
  }
}

const apply = () => {
  // Once the store has loaded it applies live edits itself (bound.state.ts),
  // and localStorage may not hold them yet.
  if (document.documentElement.dataset.appearanceOwner === "store") return
  applyAppearance(
    readStoredAppearance(),
    document.documentElement.classList.contains("dark")
  )
}

apply()

// Fired after the dark class is toggled, which can flip --muted-foreground.
window.addEventListener(THEME_CHANGE_EVENT, apply)

const syncTheme = () => {
  applyTheme(readStoredTheme())
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT))
}
// The theme was changed in another tab.
window.addEventListener("storage", (event) => {
  if (event.key !== null && event.key !== "theme") return
  syncTheme()
})
// Here rather than in useTheme: phones load no React until the menu is opened.
window
  .matchMedia("(prefers-color-scheme: dark)")
  .addEventListener("change", () => {
    if (readStoredTheme() === "system") syncTheme()
  })

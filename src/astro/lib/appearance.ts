// Applies the saved appearance settings from a page script, so pages that do
// not use React or the store for anything else do not download either. The
// appearance used to be written by a React island mounted on every page.
//
// The theme class is set by the inline script in BaseLayout before this runs;
// the settings UI still applies live edits through the store (bound.state.ts).
import type { AppearanceSettings } from "@/config/appearance-settings"
import { applyAppearance } from "@/lib/apply-appearance"

const STORAGE_KEY = "ntu-mods"

// Must match THEME_CHANGE_EVENT in @/hooks/use-theme. That module is React, so
// the name is repeated here rather than imported.
const THEME_CHANGE_EVENT = "ntumods:theme-change"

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

// useTheme dispatches this after toggling the class, and another tab's theme
// change arrives as a storage event. Both can flip --muted-foreground, which
// depends on the resolved theme. The store's own writes do not affect it.
window.addEventListener(THEME_CHANGE_EVENT, apply)
window.addEventListener("storage", (event) => {
  if (event.key !== null && event.key !== "theme") return
  apply()
})

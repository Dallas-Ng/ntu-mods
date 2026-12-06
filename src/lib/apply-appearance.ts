import {
  APPEARANCE_DENSITIES,
  CONTRAST_PRESETS,
  INDEX_TYPE_COLOR_KEYS,
  withAppearanceDefaults,
  type AppearanceSettings
} from "@/config/appearance-settings"
import { getIndexTypeVars, getTimetablePreset } from "@/lib/index-type-colors"

/**
 * Writes a set of appearance settings onto `<html>` as CSS custom properties.
 *
 * This used to live in a React provider mounted on every page. It is a plain
 * function so a page script can apply the saved settings without React, and the
 * store can apply live edits. Settings saved before a field existed are filled
 * in here, so the caller can pass whatever is in storage.
 */
export const applyAppearance = (
  appearance: Partial<AppearanceSettings> | undefined,
  isDark: boolean
) => {
  if (typeof document === "undefined") return

  const settings = withAppearanceDefaults(appearance)
  const root = document.documentElement
  const density =
    APPEARANCE_DENSITIES[settings.density] ?? APPEARANCE_DENSITIES.comfortable
  const contrast =
    CONTRAST_PRESETS[settings.contrast] ?? CONTRAST_PRESETS.normal

  root.style.setProperty(
    "--muted-foreground",
    isDark ? contrast.mutedForegroundDark : contrast.mutedForeground
  )
  root.style.setProperty("--radius", `${settings.radius / 16}rem`)
  root.style.setProperty("--cell-padding", density.cellPadding)
  root.style.setProperty("--table-padding", density.tablePadding)

  // Custom blocks and lunch keep the palette's shared alpha; only the six
  // class types have their own.
  const preset = getTimetablePreset(settings.timetableStyle)
  root.style.setProperty("--index-bg-opacity-dark", preset.opacity)
  root.style.setProperty("--index-bg-opacity-dark-hover", preset.opacityHover)

  INDEX_TYPE_COLOR_KEYS.forEach((key) => {
    const vars = getIndexTypeVars(
      settings.timetableStyle,
      key,
      settings.granularColors ? settings.typeOverrides?.[key] : undefined
    )

    Object.entries(vars).forEach(([name, value]) => {
      root.style.setProperty(name, value)
    })
  })
}

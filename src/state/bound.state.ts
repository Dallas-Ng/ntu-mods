import { create } from "zustand"
import {
  persist,
  type PersistStorage,
  type StateStorage,
  type StorageValue
} from "zustand/middleware"

import { withAppearanceDefaults } from "@/config/appearance-settings"
import { applyAppearance } from "@/lib/apply-appearance"
import { normalizeCustomCourses } from "@/lib/custom-course-migrate"

import { createFavouritesSlice, FavouritesSlice } from "./favourites.state"
import { createSettingsSlice, SettingsSlice } from "./settings.state"
import {
  createTimetableSlice,
  CURRENT_SEMESTER_CODE,
  TimetableSlice
} from "./timetable.state"

interface StoreState extends TimetableSlice, SettingsSlice, FavouritesSlice {}

export const migrateBoundState = (
  persistedState: unknown,
  version: number
): StoreState => {
  const state = persistedState as StoreState

  // v1: custom blocks gained multiple indexes (variants)
  if (version < 1) {
    state.customCourses = normalizeCustomCourses(state.customCourses)
  }

  // v2: user-owned per-module/per-index remarks
  if (version < 2) {
    state.moduleRemarks = state.moduleRemarks ?? {}
    state.indexRemarks = state.indexRemarks ?? {}
  }

  // v3: per-plan hidden modules
  if (version < 3) {
    const plans = Array.isArray(state.timetables) ? state.timetables.length : 5
    const hidden = Array.isArray(state.hiddenModules) ? state.hiddenModules : []
    state.hiddenModules = Array.from({ length: plans }, (_, i) =>
      Array.isArray(hidden[i]) ? hidden[i] : []
    )
  }

  // v4: per-type and per-module timetable colour overrides
  if (version < 4 && state.settings) {
    state.settings = {
      ...state.settings,
      appearance: withAppearanceDefaults(state.settings.appearance)
    }
  }

  // v5: each saved plan remembers the semester it was built for. v4 plans
  // carry no semester, so they are tagged with the current one. A plan last
  // edited for an earlier semester is therefore not flagged on this upgrade;
  // only later semester changes are.
  if (version < 5) {
    const plans = Array.isArray(state.timetables) ? state.timetables.length : 5
    state.planSemesters = Array.from(
      { length: plans },
      () => CURRENT_SEMESTER_CODE
    )
  }

  return state
}

// persist serialises the whole store and writes it to localStorage inside
// every set, so each keystroke in a timetable note runs JSON.stringify over
// every plan and blocks the main thread on a synchronous storage write. The
// storage below keeps only the newest value in memory and writes it on a
// trailing timer, with a synchronous flush before the page can be closed or
// hidden. The key, the version and the `{ state, version }` shape are
// unchanged; only the moment of the write moves.
const PERSIST_WRITE_DELAY_MS = 250

type CoalescingStorage = StateStorage & {
  /** Queue a write whose value is only serialised when it is flushed. */
  setItemLazy: (name: string, produce: () => string) => void
}

export const createCoalescingStorage = (): CoalescingStorage => {
  let pendingName: string | null = null
  let pendingValue: string | (() => string) | null = null
  // The storage a queued write goes to, captured when it was queued.
  let pendingStorage: Storage | null = null
  // What localStorage is known to hold per key, from the last read or write.
  // persist writes the whole store back straight after rehydrating; skipping
  // a write that matches keeps that echo from costing a storage write, and
  // from landing late over a newer value another tab saved meanwhile.
  const known = new Map<string, string | null>()

  // Serialising the whole store is the expensive part, so a lazy value is
  // only turned into a string once, when it is read or written.
  const resolvePending = () => {
    if (typeof pendingValue === "function") pendingValue = pendingValue()
    return pendingValue
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  let listening = false

  // Accessing localStorage throws when the browser blocks storage, so every
  // access is guarded and a failure falls back to not persisting, as before.
  const localStorageOrNull = () => {
    if (typeof window === "undefined") return null
    try {
      return localStorage
    } catch {
      return null
    }
  }

  const flush = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    if (pendingName === null || pendingValue === null) return
    const name = pendingName
    try {
      // Checked above, so this is a string once resolved.
      const value = resolvePending() as string
      if (known.get(name) !== value) {
        pendingStorage?.setItem(name, value)
        known.set(name, value)
      }
    } catch {
      // Quota exceeded or storage disabled mid-session: the default storage
      // threw here too. Drop the write rather than break the state update.
    } finally {
      pendingName = null
      pendingValue = null
      pendingStorage = null
    }
  }

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") flush()
  }

  const listen = () => {
    if (listening || typeof window === "undefined") return
    // Tests in a node environment stub a minimal window; only real browser
    // globals can hold the listeners.
    if (
      typeof window.addEventListener !== "function" ||
      typeof document === "undefined" ||
      typeof document.addEventListener !== "function"
    ) {
      return
    }
    listening = true
    // pagehide covers tab close, navigation and bfcache; visibilitychange
    // covers mobile backgrounding, where a tab can be discarded unseen.
    window.addEventListener("pagehide", flush)
    document.addEventListener("visibilitychange", handleVisibilityChange)
  }

  const schedule = (name: string, value: string | (() => string)) => {
    // Without storage (server render, blocked browser) there is nothing to
    // schedule, and a dangling timer must not be left behind.
    const storage = localStorageOrNull()
    if (!storage) return
    pendingStorage = storage
    pendingName = name
    pendingValue = value
    listen()
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(flush, PERSIST_WRITE_DELAY_MS)
  }

  return {
    getItem: (name) => {
      // A read must see a write that has not reached localStorage yet, or
      // persist would hydrate an older value than the one just saved.
      if (name === pendingName && pendingValue !== null) return resolvePending()
      try {
        const value = localStorageOrNull()?.getItem(name) ?? null
        known.set(name, value)
        return value
      } catch {
        return null
      }
    },
    setItem: (name, value) => schedule(name, value),
    setItemLazy: (name, produce) => schedule(name, produce),
    removeItem: (name) => {
      known.delete(name)
      if (name === pendingName) {
        pendingName = null
        pendingValue = null
        pendingStorage = null
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
      }
      try {
        localStorageOrNull()?.removeItem(name)
      } catch {
        // Nothing to persist, so there is nothing to clean up.
      }
    }
  }
}

// The JSON storage zustand ships stringifies inside every set; this one hands
// the state object to the coalescing storage and stringifies it only when the
// write is flushed, so a burst of updates costs one JSON.stringify.
const createPersistStorage = (): PersistStorage<StoreState> | undefined => {
  if (typeof window === "undefined") return undefined
  const storage = createCoalescingStorage()
  return {
    getItem: (name) => {
      const raw = storage.getItem(name) as string | null
      return raw === null ? null : (JSON.parse(raw) as StorageValue<StoreState>)
    },
    setItem: (name, value) =>
      storage.setItemLazy(name, () => JSON.stringify(value)),
    removeItem: (name) => storage.removeItem(name)
  }
}

const useBoundStore = create(
  persist<StoreState>(
    (...a) => {
      const initialState = {
        ...createTimetableSlice(...a),
        ...createSettingsSlice(...a),
        ...createFavouritesSlice(...a)
      }
      // persist rehydrates from localStorage synchronously when the store is
      // created, so a returning visitor's first client render would show
      // their saved plan while the prerendered HTML has the defaults (React
      // #418). zustand passes getServerState to useSyncExternalStore as the
      // server snapshot, which React uses while hydrating an island before
      // switching to the live state.
      Object.assign(a[2], { getServerState: () => initialState })
      return initialState
    },
    {
      name: "ntu-mods",
      version: 5,
      migrate: migrateBoundState,
      storage: createPersistStorage()
    }
  )
)

const selectAll = (state: StoreState) => state

/**
 * Main state in the app
 *
 * Zustand's default selector (api.getState) ignores the snapshot it is handed,
 * so a bare `useBoundState()` would read the live state even mid-hydration;
 * defaulting to an identity selector keeps the server snapshot in effect.
 */
export const useBoundState = Object.assign(
  (<U = StoreState>(
    selector?: (state: StoreState) => U,
    equalityFn?: (a: U, b: U) => boolean
  ) =>
    useBoundStore(
      (selector ?? selectAll) as (state: StoreState) => U,
      equalityFn as (a: U, b: U) => boolean
    )) as typeof useBoundStore,
  useBoundStore
)

// Browser state used to be synced by React islands mounted on every page:
// MobileTracker wrote `isMobile`, AppearanceStyleProvider wrote the appearance
// CSS variables. Both now run from this module, so only pages that already
// load the store pay for them. The appearance on a page without the store is
// applied from a page script instead (src/astro/lib/appearance.ts).

const MOBILE_QUERY = "(max-width: 768px)"

const trackMobileViewport = () => {
  // Tests in a node environment may stub a window without a viewport.
  if (typeof window.matchMedia !== "function") return

  const media = window.matchMedia(MOBILE_QUERY)
  const sync = () => {
    const { settings, updateSettings } = useBoundStore.getState()
    if (settings.isMobile === media.matches) return
    updateSettings({ isMobile: media.matches })
  }

  // Deferred past this module's evaluation so the first update lands after
  // React has hydrated: the prerendered HTML shows the desktop layout, and
  // getServerState keeps the hydration render matching it (see above).
  queueMicrotask(sync)
  media.addEventListener("change", sync)
}

// Must match THEME_CHANGE_EVENT in @/hooks/use-theme.
const THEME_CHANGE_EVENT = "ntumods:theme-change"

const trackAppearance = () => {
  // The store has already rehydrated here, and the page script applied the
  // same saved settings, so only a later change needs writing.
  let applied = useBoundStore.getState().settings.appearance
  const apply = () =>
    applyAppearance(
      applied,
      document.documentElement.classList.contains("dark")
    )

  // From here on the store owns the appearance. The page script reads
  // localStorage, which lags a live edit by the write delay, so it stands
  // down and a theme change is reapplied from the store instead.
  // Tests in a node environment may stub a window without events.
  if (typeof window.addEventListener === "function") {
    document.documentElement.dataset.appearanceOwner = "store"
    window.addEventListener(THEME_CHANGE_EVENT, apply)
    window.addEventListener("storage", (event) => {
      if (event.key === null || event.key === "theme") apply()
    })
  }

  useBoundStore.subscribe((state) => {
    if (state.settings.appearance === applied) return
    applied = state.settings.appearance
    apply()
  })
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  trackMobileViewport()
  trackAppearance()
}

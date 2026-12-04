import { create } from "zustand"
import { createJSONStorage, persist, StateStorage } from "zustand/middleware"

import { withAppearanceDefaults } from "@/config/appearance-settings"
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

export const createCoalescingStorage = (): StateStorage => {
  let pendingName: string | null = null
  let pendingValue: string | null = null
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
    const value = pendingValue
    pendingName = null
    pendingValue = null
    try {
      localStorageOrNull()?.setItem(name, value)
    } catch {
      // Quota exceeded or storage disabled mid-session: the default storage
      // threw here too. Drop the write rather than break the state update.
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

  return {
    getItem: (name) => {
      // A read must see a write that has not reached localStorage yet, or
      // persist would hydrate an older value than the one just saved.
      if (name === pendingName && pendingValue !== null) return pendingValue
      try {
        return localStorageOrNull()?.getItem(name) ?? null
      } catch {
        return null
      }
    },
    setItem: (name, value) => {
      // Without storage (server render, blocked browser) there is nothing to
      // schedule, and a dangling timer must not be left behind.
      if (!localStorageOrNull()) return
      pendingName = name
      pendingValue = value
      listen()
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(flush, PERSIST_WRITE_DELAY_MS)
    },
    removeItem: (name) => {
      if (name === pendingName) {
        pendingName = null
        pendingValue = null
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
      storage: createJSONStorage<StoreState>(createCoalescingStorage)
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

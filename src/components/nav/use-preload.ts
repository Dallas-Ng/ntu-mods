"use client"

import { useCallback, useEffect, useRef, useState } from "react"

// Out of Lighthouse's initial TBT window, early enough that the menus are in
// memory before the first tap on a slow phone. Hover and focus preload at once.
const IDLE_TIMEOUT = 4000

/**
 * Loads a lazily imported menu once the browser is idle, or at once when
 * someone points at or focuses its trigger. `ready` turns true when the chunk
 * has arrived, so the menu renders on the first frame it is needed.
 */
export const usePreload = (load: () => Promise<unknown>) => {
  const started = useRef(false)
  const [ready, setReady] = useState(false)

  const start = useCallback(() => {
    if (started.current) return
    started.current = true
    // A rejected chunk stays unhandled on purpose: StaleChunkReload watches
    // for it and reloads a tab left open across a deploy.
    load().then(() => setReady(true))
  }, [load])

  useEffect(() => {
    if (started.current) return
    // Safari below 18.4 has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(start, { timeout: IDLE_TIMEOUT })
      return () => window.cancelIdleCallback(id)
    }
    const id = setTimeout(start, IDLE_TIMEOUT)
    return () => clearTimeout(id)
  }, [start])

  return [ready, start] as const
}

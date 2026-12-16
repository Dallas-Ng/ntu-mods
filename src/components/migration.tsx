"use client"

import { useEffect } from "react"

import { useBoundState } from "@/state/bound.state"

export const Migration = () => {
  useEffect(() => {
    try {
      const existingKey = localStorage.getItem("lastUpdatedDate")
      const lastUpdatedDate = existingKey ? existingKey : null

      if (!lastUpdatedDate) {
        // Through the store, so a write it still has queued is cancelled too.
        useBoundState.persist.clearStorage()
        localStorage.setItem("lastUpdatedDate", new Date().toISOString())
      }
    } catch {}
  }, [])

  return <></>
}

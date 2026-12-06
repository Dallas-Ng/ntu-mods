"use client"

import { useEffect, useState } from "react"

import type { AllModule } from "@/types/mods"
import { reportError } from "@/lib/analytics"
import { fetchCachedJson } from "@/lib/data-cache"

let modulesCache: AllModule[] | null = null
let fetchPromise: Promise<AllModule[]> | null = null
const listeners = new Set<(modules: AllModule[]) => void>()

function publish(modules: AllModule[]) {
  modulesCache = modules
  for (const listener of listeners) listener(modules)
}

export function fetchAllModules(): Promise<AllModule[]> {
  if (!fetchPromise) {
    fetchPromise = fetchCachedJson<{ modules: AllModule[] }>(
      "/data/api/modules.json",
      { onUpdate: (fresh) => publish(fresh.modules) }
    )
      .then((data) => {
        const modules = data?.modules ?? []
        publish(modules)
        return modules
      })
      .catch((e) => {
        reportError("modules_fetch", e)
        fetchPromise = null
        return []
      })
  }
  return fetchPromise
}

export function useAllModules() {
  const [modules, setModules] = useState<AllModule[]>(() => modulesCache ?? [])
  const [isLoading, setIsLoading] = useState(!modulesCache)

  useEffect(() => {
    // A fresher copy from the background revalidation reaches this hook even
    // after its own fetch has resolved.
    const listener = (fresh: AllModule[]) => {
      setModules(fresh)
      setIsLoading(false)
    }
    listeners.add(listener)

    if (modulesCache) {
      listener(modulesCache)
    } else {
      fetchAllModules().then(listener)
    }

    return () => {
      listeners.delete(listener)
    }
  }, [])

  return { modules, isLoading }
}

// Just for fun: takeaway() in the browser console serves a random NTU module,
// takeaway("SC1003") a chosen one. Loaded on the first call only.
import { ACCENT, BADGE, LOGO, MUTED, PLAIN } from "@/astro/lib/console-theme"
import { fetchAllModules } from "@/hooks/use-all-modules"
import type { AllModule } from "@/types/mods"

const STEP_MS = 700

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const pick = (modules: AllModule[], code: string | undefined) => {
  if (code) return modules.find((module) => module.code === code)
  const offered = modules.filter((module) => module.isCurrentSemester)
  const pool = offered.length > 0 ? offered : modules
  return pool[Math.floor(Math.random() * pool.length)]
}

export const serveTakeaway = async (order?: unknown) => {
  const code =
    order === undefined ? undefined : String(order).trim().toUpperCase()

  // Loads while the order is being packed. Resolves to [] on failure.
  const loading = fetchAllModules()
  console.log("%cPacking your order...", MUTED)
  await wait(STEP_MS)
  console.log("%cAdding chopsticks...", MUTED)
  await wait(STEP_MS)

  const modules = await loading
  if (modules.length === 0) {
    console.log("The kitchen is closed right now. Try takeaway() again soon.")
    return
  }

  const module = pick(modules, code)
  if (!module) {
    console.log("%s is not on the menu. Try takeaway() for a surprise.", code)
    return
  }

  const au = Number(module.au)
  // %s, not interpolation: a title may contain a percent sign.
  console.log(
    `%c${LOGO}\n%cOrder up%c  %s  %s%s\n%s\n\n%cStill hungry? takeaway()`,
    ACCENT,
    BADGE,
    PLAIN,
    module.code,
    module.title,
    Number.isFinite(au) ? ` (${au} AU)` : "",
    `${location.origin}/mods/${module.code}`,
    MUTED
  )
}

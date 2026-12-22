// Just for fun: takeaway() in the browser console serves a random NTU module,
// takeaway("SC1003") a chosen one. Loaded on the first call only.
import { ACCENT, BADGE, LOGO, MUTED, PLAIN } from "@/astro/lib/console-theme"
import { fetchAllModules } from "@/hooks/use-all-modules"
import type { AllModule } from "@/types/mods"

const STEP_MS = 700

// What the kitchen says while an order is made: [first step, second step].
export const ORDER_STEPS = [
  ["Packing your order...", "Adding chopsticks..."],
  ["Firing up the wok...", "Tossing in some AUs..."],
  ["Queueing at the canteen...", "Chope-ing a table with tissue paper..."],
  ["Asking auntie for the special...", "Auntie says add egg..."],
  ["Checking what's fresh today...", "Picking the least soggy one..."],
  ["Boiling the noodles...", "Draining the prerequisites..."],
  ["Reading the menu...", "Pretending to understand the menu..."],
  ["Chopping the syllabus...", "Simmering for 13 weeks..."],
  ["Taking your order...", "Asking if you want chilli..."],
  ["Folding the box...", "Folding it again, properly..."]
] as const

// Starts anywhere, then goes in order, so none repeats until all have shown.
let nextSteps = Math.floor(Math.random() * ORDER_STEPS.length)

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

  const [first, second] = ORDER_STEPS[nextSteps]
  nextSteps = (nextSteps + 1) % ORDER_STEPS.length

  // Loads while the order is being packed. Resolves to [] on failure.
  const loading = fetchAllModules()
  console.log(`%c${first}`, MUTED)
  await wait(STEP_MS)
  console.log(`%c${second}`, MUTED)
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

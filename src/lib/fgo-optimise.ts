// FGO maths without the PDF reader in fgo.ts, so the /mcp worker can use it.

import type { Mod } from "@/lib/fgo"

/** Most AU of Major Core, ICC and MPE that can be Flexible-Graded. */
export const FGO_CORE_SUBCAP = 12

/** CGPA over letter-graded modules, treating `selected` as Flexible-Graded. */
export function cgpa(mods: Mod[], selected: ReadonlySet<string> = new Set()) {
  let points = 0
  let au = 0
  for (const m of mods) {
    if (m.status !== "graded" || selected.has(m.id)) continue
    points += m.au * m.gp
    au += m.au
  }
  return au > 0 ? points / au : 0
}

export interface ExtraUsage {
  /** Core / ICC / MPE AU already FGO'd but missing from the transcript. */
  core: number
  /** BDE AU already FGO'd but missing from the transcript. */
  bde: number
}

/**
 * Quota used so far: modules already Pass on the transcript, the picks, and
 * `extra` for earlier FGO / S/U that the transcript hides (a No Record module
 * is removed from the external transcript but still used quota).
 */
export function quotaUsage(
  mods: Mod[],
  picked: ReadonlySet<string>,
  bde: ReadonlySet<string>,
  extra: ExtraUsage = { core: 0, bde: 0 }
) {
  let total = extra.core + extra.bde
  let core = extra.core
  for (const m of mods) {
    if (m.status !== "fgo" && !picked.has(m.id)) continue
    total += m.au
    if (!bde.has(m.id)) core += m.au
  }
  return { total, core }
}

/**
 * Best subset of eligible modules to FGO. Maximising a ratio, so Dinkelbach:
 * for a target lambda, a set S reaches lambda iff sum(au * (lambda - gp)) over
 * S is at least lambda*A - P. Solve that as a 2D knapsack (total AU, core AU),
 * move lambda to the result, repeat until it stops improving.
 */
export function optimise(
  mods: Mod[],
  opts: { quota: number; bde: ReadonlySet<string>; extra?: ExtraUsage }
): Set<string> {
  const { quota, bde, extra } = opts
  const used = quotaUsage(mods, new Set(), bde, extra)
  // AU come in halves at most, so scale by 2 to stay on an integer grid.
  const capT = Math.max(0, Math.round((quota - used.total) * 2))
  const capC = Math.max(0, Math.round((FGO_CORE_SUBCAP - used.core) * 2))
  const items = mods.filter(
    (m) => m.status === "graded" && !m.locked && m.au > 0
  )

  let best = new Set<string>()
  let bestCgpa = cgpa(mods)
  let lambda = bestCgpa

  for (let iter = 0; iter < 30; iter++) {
    const picked = knapsack(items, lambda, capT, capC, bde)
    const next = cgpa(mods, picked)
    if (picked.size === 0 || next <= bestCgpa + 1e-12) break
    best = picked
    bestCgpa = next
    lambda = next
  }
  return best
}

function knapsack(
  items: Mod[],
  lambda: number,
  capT: number,
  capC: number,
  bde: ReadonlySet<string>
): Set<string> {
  const w = capC + 1
  const size = (capT + 1) * w
  let dp = new Float64Array(size)
  const take: Uint8Array[] = []

  for (const m of items) {
    const a = Math.round(m.au * 2)
    const c = bde.has(m.id) ? 0 : a
    const v = m.au * (lambda - m.gp)
    const next = dp.slice()
    const took = new Uint8Array(size)
    for (let t = a; t <= capT; t++) {
      for (let k = c; k <= capC; k++) {
        const cand = dp[(t - a) * w + (k - c)] + v
        if (cand > next[t * w + k] + 1e-12) {
          next[t * w + k] = cand
          took[t * w + k] = 1
        }
      }
    }
    dp = next
    take.push(took)
  }

  const out = new Set<string>()
  let t = capT
  let k = capC
  for (let i = items.length - 1; i >= 0; i--) {
    if (!take[i][t * w + k]) continue
    const a = Math.round(items[i].au * 2)
    out.add(items[i].id)
    t -= a
    if (!bde.has(items[i].id)) k -= a
  }
  return out
}

/**
 * The one definition of a BDE, and the objective labels a module can carry.
 *
 * Objective means taken straight from NTU's own data, never a judgement: "no
 * exam in the timetable" is a fact about the timetable, not a claim that the
 * module is easy. Pure on purpose (no React, no import.meta.env) because the
 * build script and the MCP import it too.
 */

import type { AllModule } from "@/types/mods"

/**
 * A module is a BDE when its programme keys contain GLOAD and NTU does not
 * exclude it from BDE count via `notOfferedAsBde`. NIE `AA*` electives stay
 * in.
 */
export function isBde(
  m: Pick<AllModule, "categories" | "notOfferedAsBde">
): boolean {
  return (m.categories ?? []).includes("GLOAD") && !m.notOfferedAsBde
}

export interface ModuleLabel {
  id: "noExam" | "noPrerequisites" | "passFail"
  label: string
  /** Where the label comes from, for the chip's tooltip. */
  description: string
  test: (m: AllModule) => boolean
}

export const MODULE_LABELS: ModuleLabel[] = [
  {
    id: "noExam",
    label: "No exam in timetable",
    description:
      "Not in NTU's official exam timetable for this semester. It may still have tests or coursework.",
    test: (m) => m.noExam === true
  },
  {
    id: "noPrerequisites",
    label: "No prerequisites",
    description:
      "NTU lists no prerequisite for this module. Other requirements may still apply.",
    test: (m) => m.noPrerequisites === true
  },
  {
    id: "passFail",
    label: "Pass/Fail",
    description:
      "NTU grades this module Pass or Fail instead of a letter grade.",
    test: (m) => m.gradeType === "Pass/Fail"
  }
]

/** The labels this module carries, in MODULE_LABELS order. */
export function getModuleLabels(m: AllModule): ModuleLabel[] {
  return MODULE_LABELS.filter((l) => l.test(m))
}

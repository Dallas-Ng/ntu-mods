import type { AllModule } from "@/types/mods"

/**
 * A landing page list as one string: a line per module, fields split by "|".
 *
 * The list island needs every module for its filters, and Astro serialises
 * island props as nested `[type, value]` pairs with every quote escaped. For
 * the 833 modules on /bde that came to about 480 KB of HTML attribute, and
 * parsing it delayed first paint on a phone. Packed, it is about 50 KB.
 *
 * Only the fields a list row and its filters read are kept. Landing pages list
 * the current semester only, so the "last offered" fields are not needed.
 */

const FIELD = "|"
const ROW = "\n"

// One letter per boolean flag, so a module with none costs nothing.
const FLAGS = [
  ["noExam", "e"],
  ["hasExam", "x"],
  ["noPrerequisites", "p"],
  ["notOfferedAsBde", "b"]
] as const

export function packModules(modules: AllModule[]): string {
  return modules
    .map((m) =>
      [
        m.code,
        // Neither separator appears in NTU titles today; keep it that way.
        m.title.replaceAll(FIELD, "/").replaceAll(ROW, " "),
        m.au,
        m.faculty ?? "",
        (m.categories ?? []).join(","),
        FLAGS.filter(([key]) => m[key])
          .map(([, letter]) => letter)
          .join(""),
        m.gradeType ?? ""
      ].join(FIELD)
    )
    .join(ROW)
}

export function unpackModules(packed: string): AllModule[] {
  if (!packed) return []
  return packed.split(ROW).map((line) => {
    const [code, title, au, faculty, categories, flags, gradeType] =
      line.split(FIELD)
    const module: AllModule = {
      code,
      title,
      au,
      faculty: faculty as AllModule["faculty"],
      categories: (categories
        ? categories.split(",")
        : []) as AllModule["categories"],
      isCurrentSemester: true
    }
    for (const [key, letter] of FLAGS) {
      if (flags.includes(letter)) module[key] = true
    }
    if (gradeType) module.gradeType = gradeType
    return module
  })
}

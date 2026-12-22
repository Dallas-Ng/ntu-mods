// Programme categories without the cohort data. The OpenAPI builder also runs
// under plain tsx in the Markdown build, where `import.meta.glob` is missing.

export type ProgrammeCategory =
  | "single-major"
  | "second-major"
  | "double-major"
  | "cn-yang"
  | "double-degree"
  | "integrated"
  | "usp"
  | "taisp"
  | "ngl"

export const CATEGORY_SHORT_LABELS: Record<ProgrammeCategory, string> = {
  "single-major": "Single Major",
  "second-major": "Second Major",
  "double-major": "Double Major",
  "cn-yang": "CN Yang",
  "double-degree": "Double Degree",
  integrated: "Integrated",
  usp: "USP",
  taisp: "TAISP",
  ngl: "NGL"
}

export const PROGRAMME_CATEGORIES = Object.keys(
  CATEGORY_SHORT_LABELS
) as ProgrammeCategory[]

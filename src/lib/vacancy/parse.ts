/** [vacancies, waitlist length] for one index. */
export type VacancyCounts = [number, number]

export type VacancyPage =
  /** Semester is "2026_2"; indexes may be empty. */
  | {
      kind: "ok"
      semester: string
      indexes: Record<string, VacancyCounts>
    }
  /** NTU's "Invalid Course or Course not offered" reply. */
  | { kind: "not-offered" }
  /** Anything else: a changed layout, an error page, a login wall. */
  | { kind: "unknown" }

const HEADER = /Check Vacancies,\s*(\d{4})\s+([12ST])\b/
const NOT_OFFERED = /Invalid Course or Course not offered/
const CELL = /<td[^>]*>([\s\S]*?)<\/td>/gi

// Only ever matched against digit patterns, never rendered; dropping any stray
// angle bracket left by a nested tag keeps the output plain text regardless.
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .replace(/&nbsp;/g, " ")
    .trim()

/**
 * Reads NTU's "Check Vacancies" page (aus_vacancy.check_vacancy2). Each index
 * starts a row whose first three cells are index, vacancies and waitlist; the
 * rows after it, for the same index's other classes, leave those cells blank.
 */
export function parseVacancyPage(html: string): VacancyPage {
  if (NOT_OFFERED.test(html)) return { kind: "not-offered" }
  const header = html.match(HEADER)
  if (!header) return { kind: "unknown" }

  const indexes: Record<string, VacancyCounts> = {}
  for (const row of html.split(/<tr[^>]*>/i).slice(1)) {
    const cells = [...row.matchAll(CELL)].map((m) => text(m[1]))
    if (cells.length < 3 || !/^\d{5,6}$/.test(cells[0])) continue
    const vacancies = Number(cells[1])
    const waitlist = Number(cells[2])
    if (!Number.isInteger(vacancies) || !Number.isInteger(waitlist)) continue
    indexes[cells[0]] = [vacancies, waitlist]
  }
  return { kind: "ok", semester: `${header[1]}_${header[2]}`, indexes }
}

export const getModuleUrl = (code: string) => `/mods/${code}`

/**
 * Exam rows keep the exam portal's course-code suffixes (`MA3701*`, `BF3218+`),
 * which no /mods URL answers — module pages are keyed by the bare alphanumeric
 * code. Trim them so an exam row links to its module page.
 */
export const getExamModuleUrl = (examKey: string) =>
  getModuleUrl(examKey.replace(/[^A-Z0-9]+$/, ""))

export const getModuleVersionUrl = (
  code: string,
  year: string,
  semester: string
) => `/mods/${code}/${year}/${semester}`

/**
 * A module page's path as the site builds it: /mods/CODE, or
 * /mods/CODE/YEAR/SEMESTER for one offering. Captures the code, then the year
 * and semester when there are any.
 */
export const MODULE_PAGE_PATH = /^\/mods\/([A-Z0-9]+)(?:\/(\d{4})\/([12ST]))?$/

import { parentPort, workerData } from "node:worker_threads"

import { MODULE_PAGE_PATH } from "../../src/lib/module-url.ts"

import { renderModulePage } from "./module-pages.mjs"

// One of build-markdown.mjs's workers: writes the Markdown for its share of
// the module pages and reports how many it wrote.
const { pages, site, latestSemester, latestByCode, otherSemestersByCode } =
  workerData
for (const [page, lastUpdated] of pages) {
  const [, code] = MODULE_PAGE_PATH.exec(page)
  await renderModulePage({
    page,
    site,
    lastUpdated,
    latestSemester,
    moduleLatest: latestByCode.get(code) ?? null,
    otherSemesters: otherSemestersByCode.get(code) ?? []
  })
}
parentPort.postMessage(pages.length)

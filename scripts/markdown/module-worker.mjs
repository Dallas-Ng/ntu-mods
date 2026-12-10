import { parentPort, workerData } from "node:worker_threads"

import { renderModulePage } from "./module-pages.mjs"

// One of build-markdown.mjs's workers: writes the Markdown for its share of
// the module pages and reports how many it wrote.
const { pages, site } = workerData
for (const [page, source, lastUpdated] of pages) {
  await renderModulePage({ page, source, site, lastUpdated })
}
parentPort.postMessage(pages.length)

import { getLandingPage, getPagesUnder } from "@/config/landing-pages"
import {
  getLandingChildren,
  getLandingModules
} from "@/lib/server/landing-data"

/** Page and build-time data for the hub at `root`. */
export async function getHubProps(root: string) {
  const page = getLandingPage(root)
  if (!page) throw new Error(`Missing the ${root} landing page config`)
  const [data, childPages] = await Promise.all([
    getLandingModules(page),
    getLandingChildren(root)
  ])
  return { page, data, childPages }
}

/** One prerendered route per child page under `root`. */
export function getChildPagePaths(root: string) {
  return getPagesUnder(root).map((page) => ({
    params: { slug: page.path.slice(root.length + 1) },
    props: { page }
  }))
}
